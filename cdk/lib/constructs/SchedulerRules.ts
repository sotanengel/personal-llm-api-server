import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as lambda from "aws-cdk-lib/aws-lambda";
import { Construct } from "constructs";

interface SchedulerRulesProps {
  instanceId: string;
  flushFunction: lambda.IFunction;
  region: string;
}

export class SchedulerRules extends Construct {
  constructor(scope: Construct, id: string, props: SchedulerRulesProps) {
    super(scope, id);

    const startRule = new events.Rule(this, "StartRule", {
      schedule: events.Schedule.expression("cron(0 0 * * ? *)"),
      description: "Start coding-llm at 09:00 JST (UTC 00:00)",
    });
    startRule.addTarget(
      new targets.LambdaFunction(props.flushFunction, {
        event: events.RuleTargetInput.fromObject({
          action: "start",
          instanceId: props.instanceId,
          region: props.region,
        }),
      }),
    );

    const stopRule = new events.Rule(this, "StopRule", {
      schedule: events.Schedule.expression("cron(0 13 * * ? *)"),
      description: "Stop coding-llm at 22:00 JST (UTC 13:00)",
    });
    stopRule.addTarget(
      new targets.LambdaFunction(props.flushFunction, {
        event: events.RuleTargetInput.fromObject({
          action: "flushAndStop",
          instanceId: props.instanceId,
          region: props.region,
        }),
      }),
    );
  }
}
