#!/usr/bin/env node
import * as cdk from "aws-cdk-lib";
import { CodingLlmStack } from "../lib/CodingLlmStack";

const app = new cdk.App();

const instancePattern = (app.node.tryGetContext("instancePattern") as string) ?? "C";

new CodingLlmStack(app, "CodingLlmStack", {
  instancePattern,
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION ?? "us-east-1",
  },
  description: `Personal LLM API Server - Pattern ${instancePattern}`,
});
