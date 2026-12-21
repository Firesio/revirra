#!/usr/bin/env node
import process from "node:process";
import { main, processIo } from "./cli.ts";

process.exitCode = await main(processIo());
