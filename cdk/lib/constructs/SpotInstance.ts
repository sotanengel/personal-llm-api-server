import * as cdk from "aws-cdk-lib";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as iam from "aws-cdk-lib/aws-iam";
import { Construct } from "constructs";
import * as fs from "fs";
import * as path from "path";

export type InstancePattern = "A" | "B" | "C" | "D";

interface PatternConfig {
  instanceType: string;
  ebsSize: number;
  model: string;
  maxModelLen: number;
  quantization: string;
  dtype: string;
  gpuMemUtil: number;
  maxNumSeqs: number;
}

const PATTERN_CONFIGS: Record<InstancePattern, PatternConfig> = {
  A: {
    instanceType: "g5.2xlarge",
    ebsSize: 200,
    model: "Qwen2.5-Coder-14B-Instruct-GPTQ-Int4",
    maxModelLen: 16384,
    quantization: "gptq",
    dtype: "float16",
    gpuMemUtil: 0.9,
    maxNumSeqs: 4,
  },
  B: {
    instanceType: "g5.4xlarge",
    ebsSize: 200,
    model: "Qwen/Qwen2.5-Coder-32B-Instruct-GPTQ-Int4",
    maxModelLen: 16384,
    quantization: "gptq",
    dtype: "float16",
    gpuMemUtil: 0.9,
    maxNumSeqs: 6,
  },
  C: {
    instanceType: "g6e.2xlarge",
    ebsSize: 100,
    model: "sotanengel/Qwen2.5-Coder-32B-Instruct-GPTQ-Int4",
    maxModelLen: 32768,
    quantization: "gptq",
    dtype: "bfloat16",
    gpuMemUtil: 0.9,
    maxNumSeqs: 8,
  },
  D: {
    instanceType: "g6e.4xlarge",
    ebsSize: 100,
    model: "Qwen/Qwen2.5-Coder-32B-Instruct-GPTQ-Int8",
    maxModelLen: 32768,
    quantization: "gptq",
    dtype: "bfloat16",
    gpuMemUtil: 0.92,
    maxNumSeqs: 8,
  },
};

interface SpotInstanceProps {
  pattern: InstancePattern;
  vpc: ec2.IVpc;
  sessionBucketName: string;
  sessionBucketArn: string;
  modelBucketArn?: string;
  sessionPolicyArn: string;
  cognitoUserPoolId: string;
  cognitoClientId: string;
  hfTokenSecretArn: string;
}

export class SpotInstance extends Construct {
  public readonly instance: ec2.CfnInstance;
  public readonly instanceId: string;
  public readonly role: iam.Role;

  constructor(scope: Construct, id: string, props: SpotInstanceProps) {
    super(scope, id);

    const config = PATTERN_CONFIGS[props.pattern];

    this.role = new iam.Role(this, "Role", {
      assumedBy: new iam.ServicePrincipal("ec2.amazonaws.com"),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName("AmazonSSMManagedInstanceCore"),
        iam.ManagedPolicy.fromAwsManagedPolicyName("CloudWatchAgentServerPolicy"),
        iam.ManagedPolicy.fromManagedPolicyArn(this, "LlmSessionPolicyRef", props.sessionPolicyArn),
      ],
    });

    this.role.addToPolicy(
      new iam.PolicyStatement({
        actions: ["ec2:DescribeSpotInstanceRequests"],
        resources: ["*"],
      }),
    );

    this.role.addToPolicy(
      new iam.PolicyStatement({
        actions: ["secretsmanager:GetSecretValue"],
        resources: [props.hfTokenSecretArn],
      }),
    );

    if (props.modelBucketArn) {
      this.role.addToPolicy(
        new iam.PolicyStatement({
          actions: ["s3:GetObject", "s3:ListBucket"],
          resources: [props.modelBucketArn, `${props.modelBucketArn}/*`],
        }),
      );
    }

    const instanceProfile = new iam.CfnInstanceProfile(this, "InstanceProfile", {
      roles: [this.role.roleName],
    });

    const sg = new ec2.SecurityGroup(this, "SecurityGroup", {
      vpc: props.vpc,
      description: "No ingress - SSM only",
      allowAllOutbound: true,
    });
    (sg.node.defaultChild as ec2.CfnSecurityGroup).addPropertyOverride(
      "SecurityGroupIngress",
      [],
    );

    const userdataPath = path.join(__dirname, "../../scripts/userdata.sh");
    let userdataContent = fs.existsSync(userdataPath)
      ? fs.readFileSync(userdataPath, "utf-8")
      : "#!/bin/bash\necho 'userdata placeholder'";

    userdataContent = userdataContent
      .replace("__S3_BUCKET__", props.sessionBucketName)
      .replace("__MODEL_ID__", config.model)
      .replace("__MAX_MODEL_LEN__", String(config.maxModelLen))
      .replace("__QUANTIZATION__", config.quantization)
      .replace("__DTYPE__", config.dtype)
      .replace("__GPU_MEM_UTIL__", String(config.gpuMemUtil))
      .replace("__MAX_NUM_SEQS__", String(config.maxNumSeqs))
      .replace("__COGNITO_USER_POOL_ID__", props.cognitoUserPoolId)
      .replace("__COGNITO_CLIENT_ID__", props.cognitoClientId)
      .replace("__HF_TOKEN_SECRET_ARN__", props.hfTokenSecretArn);

    const userData = cdk.Fn.base64(userdataContent);

    const subnetId = props.vpc.privateSubnets[0]?.subnetId ?? props.vpc.publicSubnets[0]?.subnetId;

    this.instance = new ec2.CfnInstance(this, "Instance", {
      instanceType: config.instanceType,
      imageId: new ec2.AmazonLinuxImage({
        generation: ec2.AmazonLinuxGeneration.AMAZON_LINUX_2023,
        cpuType: ec2.AmazonLinuxCpuType.X86_64,
      }).getImage(this).imageId,
      subnetId,
      securityGroupIds: [sg.securityGroupId],
      iamInstanceProfile: instanceProfile.ref,
      userData,
      blockDeviceMappings: [
        {
          deviceName: "/dev/xvda",
          ebs: {
            volumeSize: config.ebsSize,
            volumeType: "gp3",
            encrypted: true,
            deleteOnTermination: false,
          },
        },
      ],
      tags: [{ key: "Name", value: "coding-llm" }],
    });

    this.instance.addPropertyOverride("InstanceMarketOptions", {
      MarketType: "spot",
      SpotOptions: {
        SpotInstanceType: "persistent",
        InstanceInterruptionBehavior: "stop",
      },
    });

    this.instanceId = this.instance.ref;
  }
}
