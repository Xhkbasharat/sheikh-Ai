import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  generateDeepReasoningPlan,
  addKnowledgeGraphNode,
  deleteKnowledgeGraphNode,
  saveProjectCheckpoint,
  deleteProjectCheckpoint,
  getAdvancedIntelligenceBundle,
} from '../src/services/advancedIntelligenceService.ts';
import {
  createManagedWorkspaceFile,
  deleteManagedWorkspaceFile,
  saveVisualWorkflow,
  executeVisualWorkflow,
  deleteVisualWorkflow,
  recordCommandHistory,
  listCommandHistory,
  clearCommandHistory,
} from '../src/services/osWorkbenchService.ts';
import {
  generate3DBlueprint,
  generateVideoProduction,
  generateAppOrWebsite,
  runScenarioSimulation,
  createLearningTrack,
  updateLearningTrackProgress,
} from '../src/services/creativeIntelligenceService.ts';
import {
  validateCodeInSandbox,
  runSelfDiagnostics,
  createChangeProposal,
  approveAndDeployChangeProposal,
  rollbackChangeProposal,
  recordFrontendError,
  clearFrontendErrors,
} from '../src/services/diagnosticsAndChangeService.ts';
import { processMasterControlCommand } from '../src/services/masterControlService.ts';
import {
  sanitizeSvgMarkup,
  classifyVisualIntents,
} from '../src/services/visualResponseService.ts';

const TEST_SCOPE = `test_evo_${Date.now()}`;

async function runTests() {
  console.log('Running SHEIKH AI Ultimate Evolution test suite...');

  // 1. Section G: Sandbox Security & TypeScript Syntax Validation
  const cleanValidation = validateCodeInSandbox(
    `import React from 'react';\nexport const SafeWidget: React.FC = () => <div className="p-4">Hello Sheikh</div>;\n`,
    'component'
  );
  assert.equal(cleanValidation.passed, true, 'Clean TSX component should pass sandbox validation');
  assert.equal(cleanValidation.syntaxValid, true);
  assert.equal(cleanValidation.blockedPatterns.length, 0);

  const evalValidation = validateCodeInSandbox(
    `export function bad(x: string) { return eval(x); }`,
    'module'
  );
  assert.equal(evalValidation.passed, false, 'eval() must be strictly blocked by sandbox');
  assert.ok(evalValidation.blockedPatterns.length > 0);

  const execValidation = validateCodeInSandbox(
    `import { exec } from 'child_process';\nexport const run = () => exec('rm -rf /');`,
    'api_integration'
  );
  assert.equal(execValidation.passed, false, 'child_process must be strictly blocked by sandbox');

  const xssValidation = validateCodeInSandbox(
    `export const Bad = () => <div dangerouslySetInnerHTML={{ __html: '<img src=x onerror=alert(1)>' }} />;`,
    'component'
  );
  assert.equal(xssValidation.passed, false, 'dangerouslySetInnerHTML must be blocked by sandbox');

  const dropTableValidation = validateCodeInSandbox(
    `DROP TABLE users;`,
    'migration'
  );
  assert.equal(dropTableValidation.passed, false, 'Destructive SQL DROP TABLE must be blocked');
  console.log('  [PASS] Sandbox security & TypeScript syntax validator');

  // 2. Section A: Deep Reasoning Plan, Knowledge Graph, Project Continuity
  const plan = await generateDeepReasoningPlan(null, null, TEST_SCOPE, {
    objective: 'Launch a real-time executive analytics portal',
    depth: 'HIGH',
    constraints: 'Must protect user PII; zero downtime',
  });
  assert.ok(plan.id && plan.steps.length >= 3, 'Deep reasoning plan should produce structured steps');

  const added = await addKnowledgeGraphNode(null, TEST_SCOPE, {
    label: 'SHEIKH Quantum Core',
    kind: 'project',
    summary: 'Primary autonomous intelligence runtime',
  });
  assert.ok(added.node.id);
  assert.ok(added.nodes.some((n) => n.id === added.node.id));

  const cp = await saveProjectCheckpoint(null, TEST_SCOPE, {
    projectName: 'Executive Portal Rollout',
    tab: 'intelligence_hub',
    summary: 'Completed architecture review and security threat model.',
    nextStep: 'Deploy staging verification suite.',
    pendingItems: ['Run load test', 'Audit Firestore rules'],
  });
  assert.ok(cp.checkpoint.id);

  const bundleA = await getAdvancedIntelligenceBundle(null, TEST_SCOPE);
  assert.ok(bundleA.checkpoints.some((c) => c.id === cp.checkpoint.id));

  await deleteKnowledgeGraphNode(null, TEST_SCOPE, added.node.id);
  await deleteProjectCheckpoint(null, TEST_SCOPE, cp.checkpoint.id);
  console.log('  [PASS] Advanced Intelligence (Planner, Knowledge Graph, Continuity)');

  // 3. Section C: File Manager, Visual Workflow Engine (with approval pause gate), Command History
  const managedFile = createManagedWorkspaceFile(TEST_SCOPE, {
    name: 'architecture-notes.md',
    folder: 'specs',
    content: '# Architecture Notes\nAll services are scoped by authenticated user ID.',
    tags: ['architecture', 'security'],
  });
  assert.ok(managedFile.id && managedFile.sizeBytes > 10);
  const deletedFile = deleteManagedWorkspaceFile(TEST_SCOPE, managedFile.id);
  assert.equal(deletedFile, true);

  const wf = await saveVisualWorkflow(null, TEST_SCOPE, {
    name: 'Approval-Gated Research Brief',
    description: 'Verifies approval pause gate before final action',
    nodes: [
      { id: 'n1', type: 'trigger', label: 'Manual Trigger', x: 60, y: 120, config: {} },
      { id: 'n2', type: 'approval', label: 'Owner Authorization', x: 280, y: 120, config: {} },
      { id: 'n3', type: 'tool_action', label: 'Save Brief', x: 500, y: 120, config: {} },
    ],
    edges: [
      { id: 'e1', from: 'n1', to: 'n2' },
      { id: 'e2', from: 'n2', to: 'n3' },
    ],
  });
  const pausedRun = await executeVisualWorkflow(null, null, TEST_SCOPE, wf.id, 'Q4 security posture', false);
  assert.equal(pausedRun.lastRunStatus, 'awaiting_approval', 'Workflow with approval node must pause until approved');

  const approvedRun = await executeVisualWorkflow(null, null, TEST_SCOPE, wf.id, 'Q4 security posture', true);
  assert.equal(approvedRun.lastRunStatus, 'success', 'Workflow should complete after explicit approval');
  assert.equal(deleteVisualWorkflow(TEST_SCOPE, wf.id), true);

  const cmdEntry = await recordCommandHistory(null, TEST_SCOPE, {
    command: 'Open 3D Command Room',
    source: 'master_control',
    route: '/master-control/spatial_command',
    status: 'success',
    summary: 'Opened 3D Command Room',
    latencyMs: 18,
  });
  assert.ok(listCommandHistory(TEST_SCOPE).some((c) => c.id === cmdEntry.id));
  clearCommandHistory(TEST_SCOPE);
  console.log('  [PASS] Personal OS Workbench (Files, Visual Workflows, Command History)');

  // 4. Section D: Creative Intelligence Lab
  const bp3d = await generate3DBlueprint(null, TEST_SCOPE, { prompt: 'Holographic titanium command beacon' });
  assert.ok(bp3d.parts.length >= 2);

  const vid = await generateVideoProduction(null, TEST_SCOPE, { concept: 'Sheikh AI launch teaser', sceneCount: 3 });
  assert.equal(vid.scenes.length, 3);
  assert.equal(vid.providerStatus.veoVideoEngine, 'requires_paid_api_key');

  const appProj = await generateAppOrWebsite(null, TEST_SCOPE, { prompt: 'Minimal luxury portfolio landing page' });
  assert.ok(appProj.htmlPreview.includes('<html') || appProj.htmlPreview.includes('<!DOCTYPE'));
  assert.ok(appProj.files.length >= 2);

  const sim = await runScenarioSimulation(null, TEST_SCOPE, {
    title: 'Growth Forecast',
    scenarioPrompt: 'Evaluate 6-quarter SaaS expansion under conservative and aggressive spend',
    horizonPeriods: 6,
  });
  assert.equal(sim.timeline.length, 6);

  const track = await createLearningTrack(null, null, TEST_SCOPE, {
    topic: 'WebGL & Three.js Shaders',
    level: 'intermediate',
  });
  assert.ok(track.modules.length >= 3);
  const updatedTrack = await updateLearningTrackProgress(null, TEST_SCOPE, track.id, {
    toggleModuleId: track.modules[0].id,
    quizScorePercent: 92,
  });
  assert.ok(updatedTrack.masteryPercent > 0);
  console.log('  [PASS] Creative Intelligence Lab (3D, Video, App Factory, Simulation, Learning)');

  // 5. Section E & G: Self-Diagnostics + Governed Application Change Lifecycle (Create -> Approve -> Rollback)
  recordFrontendError(TEST_SCOPE, { message: 'Synthetic test runtime warning', source: 'unit-test' });
  const diag = await runSelfDiagnostics({
    ai: null,
    dbUserId: null,
    scopeKey: TEST_SCOPE,
  });
  assert.ok(diag.checks.length >= 6, 'Self-diagnostics must run all core subsystem probes');
  assert.ok(diag.healthScore >= 0 && diag.healthScore <= 100);
  clearFrontendErrors(TEST_SCOPE);

  const proposal = await createChangeProposal(null, null, TEST_SCOPE, {
    title: 'Executive KPI Pulse Panel',
    changeType: 'component',
    instruction: 'Add an executive KPI pulse widget displaying active tasks and alerts',
  });
  assert.equal(proposal.sandboxValidation.passed, true);
  assert.equal(proposal.status, 'validated');

  const deployed = await approveAndDeployChangeProposal(null, TEST_SCOPE, proposal.id);
  assert.equal(deployed.status, 'approved_deployed');
  assert.ok(deployed.backupSnapshot, 'Deployment must record an immutable rollback snapshot');

  const rolledBack = await rollbackChangeProposal(null, TEST_SCOPE, proposal.id);
  assert.equal(rolledBack.status, 'rolled_back');

  // Verify Master Control natural-language routing to new Evolution modules
  const mcSpatial = await processMasterControlCommand(
    null,
    null,
    TEST_SCOPE,
    'Open 3D Command Room'
  );
  assert.equal(mcSpatial.matched, true);
  assert.equal(mcSpatial.navigateTo, 'spatial_command');
  console.log('  [PASS] Self-Diagnostics, Change Engine Governance & Master Control NL Routing');

  // 6. Universal Visual AI Response Engine (SVG XSS Sanitization & Multimodal Intent Classification)
  const sanitizedSvg = sanitizeSvgMarkup(
    '<svg onload="alert(1)"><script>alert(2)</script><circle cx="50" cy="50" r="25" onclick="evil()" fill="#38bdf8" /></svg>'
  );
  assert.ok(sanitizedSvg.startsWith('<svg') && sanitizedSvg.includes('viewBox='));
  assert.equal(sanitizedSvg.includes('<script'), false, 'SVG sanitizer must remove script tags');
  assert.equal(sanitizedSvg.includes('onload='), false, 'SVG sanitizer must strip inline event handlers');
  assert.equal(sanitizedSvg.includes('onclick='), false, 'SVG sanitizer must strip onclick handlers');

  assert.ok(classifyVisualIntents('Create a futuristic titanium emblem logo').includes('image_art'));
  assert.ok(classifyVisualIntents('Chart quarterly AI adoption trends').includes('chart'));
  assert.ok(classifyVisualIntents('Map route from Dubai to Abu Dhabi').includes('map'));
  assert.ok(classifyVisualIntents('Build an interactive dark-mode calculator widget').includes('code'));
  assert.ok(classifyVisualIntents('Find playable videos about quantum computing').includes('video'));
  console.log('  [PASS] Visual AI Response Engine (Intent Classification & SVG Sanitization)');

  // Clean up test cache files created under .sheikh_cache
  const cacheDir = path.resolve(process.cwd(), '.sheikh_cache');
  if (fs.existsSync(cacheDir)) {
    for (const file of fs.readdirSync(cacheDir)) {
      if (file.includes(TEST_SCOPE)) {
        fs.rmSync(path.join(cacheDir, file), { recursive: true, force: true });
      }
    }
  }
  console.log('All SHEIKH AI Ultimate Evolution tests passed!');
}

runTests().catch((err) => {
  console.error('Evolution test suite failed:', err);
  process.exit(1);
});
