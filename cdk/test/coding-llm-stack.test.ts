import * as cdk from "aws-cdk-lib";
import { Template, Match } from "aws-cdk-lib/assertions";
import { CodingLlmStack } from "../lib/CodingLlmStack";

function makeStack(instancePattern: string) {
  const app = new cdk.App({ context: { instancePattern } });
  const stack = new CodingLlmStack(app, "TestStack", {
    instancePattern,
    env: { account: "123456789012", region: "us-east-1" },
  });
  return Template.fromStack(stack);
}

describe("CodingLlmStack - Pattern C", () => {
  const template = makeStack("C");

  test("EC2 instance uses Spot market with persistent type", () => {
    template.hasResourceProperties("AWS::EC2::Instance", {
      InstanceMarketOptions: {
        MarketType: "spot",
        SpotOptions: {
          SpotInstanceType: "persistent",
          InstanceInterruptionBehavior: "stop",
        },
      },
    });
  });

  test("EC2 instance type is g6e.2xlarge for Pattern C", () => {
    template.hasResourceProperties("AWS::EC2::Instance", {
      InstanceType: "g6e.2xlarge",
    });
  });

  test("S3 session bucket has versioning enabled", () => {
    template.hasResourceProperties("AWS::S3::Bucket", {
      VersioningConfiguration: { Status: "Enabled" },
    });
  });

  test("S3 session bucket has SSE-S3 encryption", () => {
    template.hasResourceProperties("AWS::S3::Bucket", {
      BucketEncryption: {
        ServerSideEncryptionConfiguration: [
          { ServerSideEncryptionByDefault: { SSEAlgorithm: "AES256" } },
        ],
      },
    });
  });

  test("S3 session bucket has lifecycle rule for Glacier after 90 days", () => {
    template.hasResourceProperties("AWS::S3::Bucket", {
      LifecycleConfiguration: {
        Rules: [
          {
            Transitions: [
              { StorageClass: "GLACIER", TransitionInDays: 90 },
            ],
            Status: "Enabled",
          },
        ],
      },
    });
  });

  test("Cognito User Pool has email verification", () => {
    template.hasResourceProperties("AWS::Cognito::UserPool", {
      AutoVerifiedAttributes: ["email"],
      UsernameAttributes: ["email"],
    });
  });

  test("EventBridge rule for 09:00 JST start exists (UTC 00:00)", () => {
    template.hasResourceProperties("AWS::Events::Rule", {
      ScheduleExpression: "cron(0 0 * * ? *)",
    });
  });

  test("EventBridge rule for 22:00 JST stop exists (UTC 13:00)", () => {
    template.hasResourceProperties("AWS::Events::Rule", {
      ScheduleExpression: "cron(0 13 * * ? *)",
    });
  });

  test("Security Group has no ingress rules", () => {
    template.hasResourceProperties("AWS::EC2::SecurityGroup", {
      GroupDescription: "No ingress - SSM only",
      SecurityGroupIngress: [],
    });
  });

  test("IAM role has SSM managed policy", () => {
    template.hasResourceProperties("AWS::IAM::Role", {
      ManagedPolicyArns: Match.arrayWith([
        { "Fn::Join": ["", ["arn:", { Ref: "AWS::Partition" }, ":iam::aws:policy/AmazonSSMManagedInstanceCore"]] },
      ]),
    });
  });
});

describe("CodingLlmStack - Pattern A", () => {
  const template = makeStack("A");

  test("EC2 instance type is g5.2xlarge for Pattern A", () => {
    template.hasResourceProperties("AWS::EC2::Instance", {
      InstanceType: "g5.2xlarge",
    });
  });
});

describe("CodingLlmStack - Pattern D", () => {
  const template = makeStack("D");

  test("EC2 instance type is g6e.4xlarge for Pattern D", () => {
    template.hasResourceProperties("AWS::EC2::Instance", {
      InstanceType: "g6e.4xlarge",
    });
  });
});
