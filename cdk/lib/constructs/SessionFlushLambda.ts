import * as cdk from "aws-cdk-lib";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as iam from "aws-cdk-lib/aws-iam";
import { Construct } from "constructs";

export class SessionFlushLambda extends Construct {
  public readonly function: lambda.Function;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    this.function = new lambda.Function(this, "Function", {
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: "index.handler",
      timeout: cdk.Duration.seconds(60),
      code: lambda.Code.fromInline(`
const { EC2Client, StartInstancesCommand, StopInstancesCommand } = require("@aws-sdk/client-ec2");
const { SSMClient, SendCommandCommand } = require("@aws-sdk/client-ssm");

exports.handler = async (event) => {
  const { action, instanceId, region } = event;
  const ec2 = new EC2Client({ region });
  const ssm = new SSMClient({ region });

  if (action === "start") {
    await ec2.send(new StartInstancesCommand({ InstanceIds: [instanceId] }));
    console.log("Started instance:", instanceId);
    return { statusCode: 200 };
  }

  if (action === "flushAndStop") {
    try {
      await ssm.send(new SendCommandCommand({
        InstanceIds: [instanceId],
        DocumentName: "AWS-RunShellScript",
        Parameters: {
          commands: [
            "curl -s -X POST http://localhost:8001/sessions/flush || true",
            "sleep 5",
          ],
        },
      }));
    } catch (err) {
      console.warn("Flush command failed (instance may not be running):", err);
    }
    await ec2.send(new StopInstancesCommand({ InstanceIds: [instanceId] }));
    console.log("Stopped instance:", instanceId);
    return { statusCode: 200 };
  }

  throw new Error("Unknown action: " + action);
};
      `),
    });

    this.function.addToRolePolicy(
      new iam.PolicyStatement({
        actions: [
          "ec2:StartInstances",
          "ec2:StopInstances",
          "ssm:SendCommand",
          "ssm:GetCommandInvocation",
        ],
        resources: ["*"],
      }),
    );
  }
}
