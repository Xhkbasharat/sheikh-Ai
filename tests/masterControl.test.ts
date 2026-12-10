import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  getMasterControlBundle,
  processMasterControlCommand,
  approvePendingProposal,
  undoMasterControlChange,
  redoMasterControlChange,
  restoreMasterControlVersion,
  deleteCustomAgent,
  updateCustomWorkspacePage,
  deleteCustomWorkspacePage,
} from '../src/services/masterControlService.ts';

async function runTests() {
  const sessionKey = `test-mc-${Date.now()}`;

  try {
    // 1. Change dashboard theme through chat
    const themeRes = await processMasterControlCommand(
      null,
      null,
      sessionKey,
      'Change the dashboard theme to platinum silver'
    );
    assert.equal(themeRes.matched, true);
    assert.equal(themeRes.applied, true);
    assert.equal(themeRes.state.visual.themePreset, 'platinum_silver');

    // 2. Change avatar colour + accessory through chat
    const avatarRes = await processMasterControlCommand(
      null,
      null,
      sessionKey,
      'Change avatar colour to gold and add a royal crown'
    );
    assert.equal(avatarRes.matched, true);
    assert.equal(avatarRes.applied, true);
    assert.equal(avatarRes.state.avatar.chassisFinish, 'obsidian_gold');
    assert.equal(avatarRes.state.avatar.accessory, 'royal_crown');

    // 3. Change animation speed through chat
    const speedRes = await processMasterControlCommand(
      null,
      null,
      sessionKey,
      'Increase avatar animation speed to 1.8x'
    );
    assert.equal(speedRes.matched, true);
    assert.equal(speedRes.applied, true);
    assert.equal(speedRes.state.avatar.animationSpeed, 1.8);

    // 4. Add a dashboard widget through chat
    const addWidgetRes = await processMasterControlCommand(
      null,
      null,
      sessionKey,
      'Add a weather widget to dashboard'
    );
    assert.equal(addWidgetRes.matched, true);
    assert.equal(addWidgetRes.applied, true);
    assert.equal(
      addWidgetRes.state.visual.widgets.find((w) => w.id === 'weather')?.enabled,
      true
    );

    // 5. Remove a widget / panel through chat
    const rmWidgetRes = await processMasterControlCommand(
      null,
      null,
      sessionKey,
      'Remove the finance panel'
    );
    assert.equal(rmWidgetRes.matched, true);
    assert.equal(rmWidgetRes.applied, true);
    assert.equal(
      rmWidgetRes.state.visual.widgets.find((w) => w.id === 'finance')?.enabled,
      false
    );
    assert.ok(rmWidgetRes.state.visual.disabledModules.includes('finance'));

    // 6. Create a new AI agent through chat
    const agentRes = await processMasterControlCommand(
      null,
      null,
      sessionKey,
      'Create a new agent for research'
    );
    assert.equal(agentRes.matched, true);
    assert.equal(agentRes.applied, true);
    assert.ok(agentRes.createdAgent);
    assert.ok(agentRes.customAgents.length >= 1);

    // Create Custom Workspace Page through chat
    const pageRes = await processMasterControlCommand(
      null,
      null,
      sessionKey,
      'Add another page called My Projects'
    );
    assert.equal(pageRes.matched, true);
    assert.equal(pageRes.applied, true);
    assert.equal(pageRes.createdPage?.title, 'My Projects');
    assert.equal(pageRes.navigateTo, 'custom:my_projects');

    // Update & delete task in workspace
    const updatedWs = await updateCustomWorkspacePage(null, sessionKey, 'my_projects', {
      notesMarkdown: '# Roadmap',
      tasks: [{ id: 't1', title: 'Ship v2', status: 'in_progress', createdAt: new Date().toISOString() }],
    });
    assert.equal(updatedWs.state.customPages[0].tasks.length, 1);

    // 7. Restore previous dashboard configuration + undo/redo
    const beforeUndoTheme = updatedWs.state.visual.themePreset;
    const undoRes = await undoMasterControlChange(null, sessionKey);
    assert.equal(undoRes.restored, true);
    const redoRes = await redoMasterControlChange(null, sessionKey);
    assert.equal(redoRes.restored, true);
    assert.equal(redoRes.state.visual.themePreset, beforeUndoTheme);

    const firstVersion = redoRes.versions[redoRes.versions.length - 1];
    const restoreRes = await restoreMasterControlVersion(null, sessionKey, firstVersion.id);
    assert.equal(restoreRes.restored, true);

    // Also test NL "Restore the previous dashboard configuration"
    const nlRestore = await processMasterControlCommand(
      null,
      null,
      sessionKey,
      'Restore the previous dashboard configuration'
    );
    assert.equal(nlRestore.matched, true);

    // 8. Disable all automations kill-switch
    const killRes = await processMasterControlCommand(
      null,
      null,
      sessionKey,
      'Disable all automations'
    );
    assert.equal(killRes.matched, true);
    assert.equal(killRes.state.authority.automationsDisabled, true);

    // 9. Change assistant personality
    const persRes = await processMasterControlCommand(
      null,
      null,
      sessionKey,
      'Change your personality to friendly and warm'
    );
    assert.equal(persRes.matched, true);
    assert.equal(persRes.state.personalization.personalityPreset, 'friendly_companion');

    // 10. Apply complete dashboard redesign (Preview + Approval flow)
    const redesignProposalRes = await processMasterControlCommand(
      null,
      null,
      sessionKey,
      'Apply a complete futuristic spaceship dashboard redesign'
    );
    assert.equal(redesignProposalRes.matched, true);
    assert.equal(redesignProposalRes.requiresApproval, true);
    assert.equal(redesignProposalRes.applied, false);
    assert.ok(redesignProposalRes.pendingProposal);

    const approvedRes = await approvePendingProposal(
      null,
      sessionKey,
      redesignProposalRes.pendingProposal!.id
    );
    assert.equal(approvedRes.applied, true);
    assert.equal(approvedRes.state.visual.holographicEnvironment, 'spaceship_hud');
    assert.equal(approvedRes.state.visual.layoutPreset, 'centered_avatar');

    // Non-control ordinary question should return matched: false
    const nonMatch = await processMasterControlCommand(
      null,
      null,
      sessionKey,
      'What is the speed of light in vacuum?'
    );
    assert.equal(nonMatch.matched, false);

    // Clean up custom agent & page
    await deleteCustomAgent(null, sessionKey, agentRes.createdAgent!.slug);
    await deleteCustomWorkspacePage(null, sessionKey, 'my_projects');
    const finalBundle = await getMasterControlBundle(null, sessionKey);
    assert.equal(finalBundle.customAgents.length, 0);

    console.log('All Master Control Service tests passed cleanly!');
  } finally {
    // Cleanup temporary disk cache file created during unit test
    const cacheDir = path.join(process.cwd(), '.sheikh_cache');
    if (fs.existsSync(cacheDir)) {
      for (const f of fs.readdirSync(cacheDir)) {
        if (f.startsWith('master_')) {
          try {
            fs.unlinkSync(path.join(cacheDir, f));
          } catch {}
        }
      }
    }
  }
}

runTests().catch((err) => {
  console.error('Master Control test failed:', err);
  process.exit(1);
});
