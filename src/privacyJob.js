// Clina privacy job handler: scheduled Personal Data Reporting.
//
// Manifest wiring: `scheduledTrigger` key "privacy-report-trigger" runs
// this daily (handler "privacyJob.run"). Scheduled triggers run WITHOUT a
// user context, so only KVS and the Privacy API (both app-identity) are
// used — no Teamwork Graph, no product REST calls. All logic lives in
// src/core/privacy.js; this file only wires the real Forge adapters.
import { privacy } from '@forge/api';
import { listByPrefix, getStoredValue, setStoredValue } from './core/store.js';
import { runPrivacyJob } from './core/privacy.js';

export async function run() {
  await runPrivacyJob({
    listByPrefix,
    getValue: getStoredValue,
    setValue: setStoredValue,
    reportPersonalData: (accounts) => privacy.reportPersonalData(accounts),
  });
}
