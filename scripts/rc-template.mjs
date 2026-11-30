// Generates remoteconfig.template.json from the app's built-in defaults.
// Deploy it with: firebase deploy --only remoteconfig
import { readFileSync, writeFileSync } from 'node:fs';

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const patterns = read('../src/lib/threat-patterns.json');
const d = read('../src/lib/rc-defaults.json');

const param = (value, valueType, description) => ({ defaultValue: { value: String(value) }, valueType, description });

const template = {
  parameters: {
    threat_patterns: param(JSON.stringify(patterns), 'JSON', 'Scam phrase patterns checked instantly on device. Push new wording here to update every user without a release.'),
    threat_patterns_version: param(d.threat_patterns_version, 'STRING', 'Shown in the app so users can see which pattern set is active.'),
    escalation_min_confidence: param(d.escalation_min_confidence, 'NUMBER', 'Below this first-opinion confidence (0-1), ask the cloud expert.'),
    escalation_risk_low: param(d.escalation_risk_low, 'NUMBER', 'Start of the grey-zone risk band that triggers a cloud second opinion.'),
    escalation_risk_high: param(d.escalation_risk_high, 'NUMBER', 'End of the grey-zone risk band.'),
    cloud_triage_model: param(d.cloud_triage_model, 'STRING', 'Cloud model used when Gemini Nano is not available on the device.'),
    cloud_expert_model: param(d.cloud_expert_model, 'STRING', 'Cloud model used for escalated second opinions.'),
    max_on_device_chars: param(d.max_on_device_chars, 'NUMBER', 'Longest text Gemini Nano reads in one go. Longer messages are escalated.'),
  },
};

writeFileSync(new URL('../remoteconfig.template.json', import.meta.url), `${JSON.stringify(template, null, 2)}\n`);
console.log('Wrote remoteconfig.template.json');
