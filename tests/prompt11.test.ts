import assert from 'node:assert/strict';
import { SPECIALIST_AGENTS } from '../src/services/agentCatalog.ts';
import { SECURE_TOOL_REGISTRY } from '../src/services/toolRegistry.ts';
import {
  getDigitalTwinProfile,
  updateDigitalTwinProfile,
  recordTwinObservation,
  resetDigitalTwinProfile,
} from '../src/services/digitalTwinService.ts';
import {
  createProjectMission,
  controlMission,
  listMissions,
  deleteMission,
} from '../src/services/missionControlService.ts';
import {
  addFinanceEntry,
  upsertFinanceBudget,
  importFinanceCsv,
  listFinanceData,
  computeFinanceSummary,
  deleteFinanceEntry,
} from '../src/services/financeService.ts';
import {
  getSmartHomeStatus,
  invokeSmartHomeService,
} from '../src/services/smartHomeService.ts';
import { generateFeatureTrackerReport } from '../src/services/featureTrackerService.ts';
import { isOperatorAdmin } from '../src/services/observabilityService.ts';
import { fetchLiveIntelligenceCentre } from '../src/services/liveIntelService.ts';

async function runTests() {
  // 1. Agent Catalog & Tool Registry counts
  assert.equal(SPECIALIST_AGENTS.length, 20, 'Expected 20 specialist agents');
  assert.ok(SECURE_TOOL_REGISTRY.length >= 30, `Expected at least 30 registered tools, got ${SECURE_TOOL_REGISTRY.length}`);

  const requiredSlugs = [
    'executive',
    'google_search',
    'youtube_research',
    'social_media',
    'research',
    'browser',
    'computer_control',
    'coding',
    'document',
    'personal_assistant',
    'communication',
    'data_analyst',
    'creative',
    'knowledge',
    'automation',
    'finance',
    'security',
    'project_manager',
    'translation',
    'quality_assurance',
  ];
  for (const slug of requiredSlugs) {
    assert.ok(
      SPECIALIST_AGENTS.some((a) => a.slug === slug),
      `Missing specialist agent: ${slug}`
    );
  }

  const requiredTools = [
    'digital_twin_recommend',
    'project_plan_create',
    'finance_budget_analyze',
    'security_posture_audit',
    'translate_text',
    'live_intel_fetch',
    'qa_verify_output',
  ];
  for (const toolName of requiredTools) {
    assert.ok(
      SECURE_TOOL_REGISTRY.some((t) => t.name === toolName),
      `Missing Prompt 11 tool: ${toolName}`
    );
  }

  // 2. Digital Twin CRUD, Observation Gate & Recommendations (Guest session)
  const twinSession = 'test-twin-session';
  const initialTwin = await getDigitalTwinProfile(null, twinSession);
  assert.equal(initialTwin.id, 'default');
  assert.equal(initialTwin.learningEnabled, true);
  assert.ok(Array.isArray(initialTwin.recommendations) && initialTwin.recommendations.length > 0);

  const updatedTwin = await updateDigitalTwinProfile(
    null,
    {
      longTermProjects: ['SHEIKH AI Launch'],
      goals: ['Zero-regression release'],
      preferredCommunicationStyle: 'Direct bullet brief',
    },
    twinSession
  );
  assert.deepEqual(updatedTwin.longTermProjects, ['SHEIKH AI Launch']);
  assert.ok(
    updatedTwin.recommendations?.some((r) => r.suggestedTab === 'missions'),
    'Expected contextual mission recommendation once a long-term project exists'
  );

  const obsOk = await recordTwinObservation(null, null, 'Flagship project: Cloud Sync Hardening', twinSession);
  assert.equal(obsOk.learned, true);
  assert.ok(obsOk.profile.longTermProjects.some((p) => p.includes('Cloud Sync Hardening')));

  await updateDigitalTwinProfile(null, { learningEnabled: false }, twinSession);
  const obsPaused = await recordTwinObservation(null, null, 'Should not learn while paused', twinSession);
  assert.equal(obsPaused.learned, false);

  const resetTwin = await resetDigitalTwinProfile(null, twinSession);
  assert.equal(resetTwin.longTermProjects.length, 0);
  assert.equal(resetTwin.learningEnabled, true);

  // 3. Mission Control lifecycle (offline deterministic scaffold + approval gate)
  const missionSession = 'test-mission-session';
  const plannedMission = await createProjectMission(
    null,
    null,
    {
      objective: 'Build interactive analytics portal with automated QA',
      executionMode: 'approval',
      autoStart: true,
    },
    missionSession
  );
  assert.equal(plannedMission.milestones.length, 4);
  assert.equal(plannedMission.status, 'awaiting_approval', 'Milestone 3 requires approval in approval mode');

  const pausedMission = await controlMission(null, null, plannedMission.id, 'pause', missionSession);
  assert.equal(pausedMission.status, 'paused');

  const completedMission = await controlMission(null, null, plannedMission.id, 'approve_and_continue', missionSession);
  assert.equal(completedMission.status, 'completed');
  assert.equal(completedMission.progressPercent, 100);
  assert.ok(completedMission.summaryMarkdown.includes('# Mission Report:'));
  assert.equal(completedMission.artifacts.length, 4);

  const listed = await listMissions(null, missionSession);
  assert.equal(listed.length, 1);

  await deleteMission(null, plannedMission.id, missionSession);
  const afterDelete = await listMissions(null, missionSession);
  assert.equal(afterDelete.length, 0);

  // 4. Finance Intelligence deterministic computation, alerts & CSV import
  const finSession = 'test-finance-session';
  const inc = await addFinanceEntry(
    null,
    {
      type: 'income',
      category: 'Consulting',
      description: 'Monthly Retainer',
      amount: 5000,
      currency: 'USD',
      entryDate: '2026-11-01',
    },
    finSession
  );
  await upsertFinanceBudget(null, { category: 'Software', monthlyLimit: 100, currency: 'USD' }, finSession);
  const csvResult = await importFinanceCsv(
    null,
    'date,type,category,description,amount,currency\n2026-11-05,subscription,Software,Cloud Suite,150,USD\n2026-11-06,expense,Office,Desk Lamp,80,USD',
    finSession
  );
  assert.equal(csvResult.importedCount, 2);

  const finData = await listFinanceData(null, finSession);
  assert.equal(finData.summary.totalIncome, 5000);
  assert.equal(finData.summary.totalExpenses, 230);
  assert.equal(finData.summary.totalSubscriptions, 150);
  assert.equal(finData.summary.netSavings, 4770);
  assert.ok(
    finData.summary.alerts.some((a) => a.severity === 'warning' && a.message.includes('Software')),
    'Expected overspend warning alert for Software budget'
  );

  const manualSummary = computeFinanceSummary(finData.entries, finData.budgets);
  assert.equal(manualSummary.forecast.horizonMonths, 6);
  await deleteFinanceEntry(null, inc.id, finSession);

  // 5. Smart Home honest disconnected state & safety error
  const smartStatus = await getSmartHomeStatus('unconnected-session');
  assert.equal(smartStatus.configured, false);
  assert.equal(smartStatus.connected, false);
  assert.equal(smartStatus.entities.length, 0);

  await assert.rejects(
    () =>
      invokeSmartHomeService('unconnected-session', {
        entityId: 'lock.front_door',
        service: 'unlock',
        confirmSafetyAction: false,
      }),
    /not connected/i
  );

  // 6. Feature Tracker Report & Admin Observability Gate
  const tracker = await generateFeatureTrackerReport({
    geminiConfigured: false,
    sessionKey: 'unconnected-session',
    hasGoogleWorkspaceToken: false,
    metaConfigured: false,
  });
  const validStatuses = new Set([
    'Fully implemented and verified',
    'Implemented but awaiting credentials',
    'Partially implemented',
    'Not implemented',
    'Failed verification',
  ]);
  assert.ok(tracker.features.length >= 16);
  for (const f of tracker.features) {
    assert.ok(validStatuses.has(f.status), `Invalid feature status "${f.status}" on ${f.id}`);
  }

  assert.equal(await isOperatorAdmin({ email: 'xhkbasharat786@gmail.com' }), true);
  assert.equal(await isOperatorAdmin({ email: 'other@example.com' }), false);
  assert.equal(await isOperatorAdmin(null), false);

  // 7. Live Intelligence Centre feed schema (tolerates LIVE, CACHED, or UNAVAILABLE in restricted sandboxes)
  const live = await fetchLiveIntelligenceCentre('London');
  assert.equal(live.feeds.length, 4);
  for (const feed of live.feeds) {
    assert.ok(['LIVE', 'CACHED', 'UNAVAILABLE'].includes(feed.status));
  }
  assert.ok(['LIVE', 'CACHED', 'UNAVAILABLE'].includes(live.weather.status));
  assert.ok(Array.isArray(live.items));

  console.log('[prompt11.test] All Prompt 11 domain & security invariants passed.');
}

runTests().catch((err) => {
  console.error('[prompt11.test] FAILED:', err);
  process.exit(1);
});
