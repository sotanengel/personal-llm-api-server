import * as cdk from "aws-cdk-lib";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager";
import { Construct } from "constructs";
import { SessionBucket } from "./constructs/SessionBucket";
import { AuthPool } from "./constructs/AuthPool";
import { SpotInstance, InstancePattern } from "./constructs/SpotInstance";
import { SessionFlushLambda } from "./constructs/SessionFlushLambda";
import { SchedulerRules } from "./constructs/SchedulerRules";

interface CodingLlmStackProps extends cdk.StackProps {
  instancePattern: string;
}

export class CodingLlmStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: CodingLlmStackProps) {
    super(scope, id, props);

    const pattern = (props.instancePattern ?? "C") as InstancePattern;
    if (!["A", "B", "C", "D"].includes(pattern)) {
      throw new Error(`Invalid instancePattern: ${pattern}. Must be A, B, C, or D.`);
    }

    const vpc = new ec2.Vpc(this, "Vpc", {
      maxAzs: 1,
      natGateways: 0,
      subnetConfiguration: [
        {
          name: "public",
          subnetType: ec2.SubnetType.PUBLIC,
          cidrMask: 24,
        },
      ],
    });

    const hfTokenSecret = new secretsmanager.Secret(this, "HfTokenSecret", {
      secretName: "coding-llm/hf-token",
      description: "HuggingFace API token for model downloads",
    });

    const sessionBucket = new SessionBucket(this, "SessionBucket");
    const authPool = new AuthPool(this, "AuthPool");
    const flushLambda = new SessionFlushLambda(this, "SessionFlushLambda");

    const spotInstance = new SpotInstance(this, "SpotInstance", {
      pattern,
      vpc,
      sessionBucketName: sessionBucket.bucket.bucketName,
      sessionBucketArn: sessionBucket.bucket.bucketArn,
      sessionPolicyArn: sessionBucket.policy.managedPolicyArn,
      cognitoUserPoolId: authPool.userPool.userPoolId,
      cognitoClientId: authPool.userPoolClient.userPoolClientId,
      hfTokenSecretArn: hfTokenSecret.secretArn,
    });

    new SchedulerRules(this, "SchedulerRules", {
      instanceId: spotInstance.instanceId,
      flushFunction: flushLambda.function,
      region: this.region,
    });

    new cdk.CfnOutput(this, "InstanceId", {
      value: spotInstance.instanceId,
      description: "EC2 Spot Instance ID",
    });
    new cdk.CfnOutput(this, "SessionBucketName", {
      value: sessionBucket.bucket.bucketName,
      description: "S3 bucket for session storage",
    });
    new cdk.CfnOutput(this, "UserPoolId", {
      value: authPool.userPool.userPoolId,
      description: "Cognito User Pool ID",
    });
    new cdk.CfnOutput(this, "UserPoolClientId", {
      value: authPool.userPoolClient.userPoolClientId,
      description: "Cognito User Pool Client ID",
    });
    new cdk.CfnOutput(this, "LlmStartAlias", {
      value: [
        "aws ssm start-session",
        `--target ${spotInstance.instanceId}`,
        "--document-name AWS-StartPortForwardingSession",
        "--parameters portNumber=8001,localPortNumber=8001",
      ].join(" "),
      description: "Command to start SSM tunnel",
    });
  }
}
