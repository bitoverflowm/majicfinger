import { evaluateParityGate, formatGateReport } from "../src/lib/jarvis/parity/gate.js";

const result = evaluateParityGate();
process.stdout.write(formatGateReport(result));
if (!result.ok) process.exit(1);
