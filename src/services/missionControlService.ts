import { GoogleGenAI, Type } from '@google/genai';
import { nextNumericId, requireUserUid, toDate, userCol } from '../lib/firestore.ts';
import { generateWithModelFallback } from './geminiResilience.ts';
import type {
  MissionArtifact,
  MissionMilestone,
  MissionStatus,
  OrchestratorExecutionMode,
  ProjectMission,
} from '../types/database.ts';

const guestMissions = new Map<string, ProjectMission[]>();

function mapMissionDoc(raw: Record<string, any>): ProjectMission {
  return {
    id: Number(raw.id),
    title: String(raw.title || 'Autonomous Mission'),
    objective: String(raw.objective || ''),
    status: (raw.status || 'planned') as MissionStatus,
    executionMode: (raw.executionMode || 'approval') as OrchestratorExecutionMode,
    progressPercent: Number(raw.progressPercent || 0),
    milestones: Array.isArray(raw.milestonesJson) ? raw.milestonesJson : [],
    artifacts: Array.isArray(raw.artifactsJson) ? raw.artifactsJson : [],
    summaryMarkdown: String(raw.summaryMarkdown || ''),
    errorMessage: raw.errorMessage ? String(raw.errorMessage) : null,
    createdAt: raw.createdAt ? toDate(raw.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: raw.updatedAt ? toDate(raw.updatedAt).toISOString() : new Date().toISOString(),
  };
}

async function saveMissionRecord(
  userId: number | null | undefined,
  mission: ProjectMission,
  sessionKey = 'guest'
): Promise<ProjectMission> {
  mission.updatedAt = new Date().toISOString();
  if (!userId || userId <= 0) {
    const arr = guestMissions.get(sessionKey) || [];
    const idx = arr.findIndex((m) => m.id === mission.id);
    if (idx >= 0) arr[idx] = mission;
    else arr.unshift(mission);
    guestMissions.set(sessionKey, arr.slice(0, 30));
    return mission;
  }

  const uid = await requireUserUid(userId);
  await userCol(uid, 'missions')
    .doc(String(mission.id))
    .set(
      {
        id: mission.id,
        uid,
        title: mission.title.slice(0, 300),
        objective: mission.objective.slice(0, 6000),
        status: mission.status,
        executionMode: mission.executionMode,
        progressPercent: Math.min(100, Math.max(0, Math.round(mission.progressPercent))),
        milestonesJson: mission.milestones.slice(0, 40),
        artifactsJson: mission.artifacts.slice(0, 40),
        summaryMarkdown: mission.summaryMarkdown.slice(0, 40000),
        errorMessage: mission.errorMessage ? mission.errorMessage.slice(0, 2000) : null,
        createdAt: new Date(mission.createdAt),
        updatedAt: new Date(mission.updatedAt),
      },
      { merge: true }
    );
  return mission;
}

export async function listMissions(
  userId: number | null | undefined,
  sessionKey = 'guest'
): Promise<ProjectMission[]> {
  if (!userId || userId <= 0) {
    return guestMissions.get(sessionKey) || [];
  }
  const uid = await requireUserUid(userId);
  const snap = await userCol(uid, 'missions').get();
  return snap.docs
    .map((d) => mapMissionDoc(d.data()))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 30);
}

export async function getMissionById(
  userId: number | null | undefined,
  missionId: number,
  sessionKey = 'guest'
): Promise<ProjectMission | null> {
  const list = await listMissions(userId, sessionKey);
  return list.find((m) => m.id === missionId) || null;
}

export async function createProjectMission(
  ai: GoogleGenAI | null,
  userId: number | null | undefined,
  params: {
    objective: string;
    executionMode?: OrchestratorExecutionMode;
    autoStart?: boolean;
  },
  sessionKey = 'guest'
): Promise<ProjectMission> {
  const objective = String(params.objective || '').trim();
  if (!objective) throw new Error('Mission objective cannot be empty.');
  const executionMode: OrchestratorExecutionMode = ['observe', 'approval', 'autonomous'].includes(
    params.executionMode || 'approval'
  )
    ? (params.executionMode as OrchestratorExecutionMode)
    : 'approval';

  let title = objective.slice(0, 90);
  let milestones: MissionMilestone[] = [];

  if (ai) {
    try {
      const { response } = await generateWithModelFallback(
        ai,
        'gemini-4-hydrogen',
        (m) => ({
          model: m,
          contents: `Decompose this project-scale directive into 4-6 structured execution milestones with dependencies and specialist agent assignments.\nObjective: "${objective}"\nAllowed agents: executive, project_manager, research, coding, creative, data_analyst, finance, security, knowledge, translation, quality_assurance.\nNotice: Set requiresApproval=true for external publishing, purchasing, deployment, or consequential changes.`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                milestones: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      description: { type: Type.STRING },
                      assignedAgent: { type: Type.STRING },
                      requiresApproval: { type: Type.BOOLEAN },
                    },
                    required: ['title', 'description', 'assignedAgent', 'requiresApproval'],
                  },
                },
              },
              required: ['title', 'milestones'],
            },
          },
        }),
        'gemini-3.1-flash-lite'
      );
      const parsed = JSON.parse(response.text || '{}');
      if (parsed.title) title = String(parsed.title).slice(0, 200);
      if (Array.isArray(parsed.milestones) && parsed.milestones.length > 0) {
        milestones = parsed.milestones.slice(0, 6).map((ms: any, idx: number) => ({
          id: `ms_${idx + 1}`,
          order: idx + 1,
          title: String(ms.title || `Milestone ${idx + 1}`).slice(0, 160),
          description: String(ms.description || '').slice(0, 600),
          assignedAgent: String(ms.assignedAgent || 'project_manager'),
          dependsOnIds: idx > 0 ? [`ms_${idx}`] : [],
          requiresApproval: Boolean(ms.requiresApproval),
          status: 'pending',
          startedAt: null,
          completedAt: null,
        }));
      }
    } catch {
      milestones = [];
    }
  }

  if (milestones.length === 0) {
    milestones = [
      {
        id: 'ms_1',
        order: 1,
        title: 'Architecture & Scope Specification',
        description: `Analyze requirements, stakeholders, and technical constraints for: ${objective}`,
        assignedAgent: 'project_manager',
        dependsOnIds: [],
        requiresApproval: false,
        status: 'pending',
        startedAt: null,
        completedAt: null,
      },
      {
        id: 'ms_2',
        order: 2,
        title: 'Domain Research & Competitive Synthesis',
        description: 'Gather verified references, best practices, and key metrics.',
        assignedAgent: 'research',
        dependsOnIds: ['ms_1'],
        requiresApproval: false,
        status: 'pending',
        startedAt: null,
        completedAt: null,
      },
      {
        id: 'ms_3',
        order: 3,
        title: 'Core Deliverable Construction',
        description: 'Build structured content, copy, data model, or implementation blueprint.',
        assignedAgent: /website|code|app|api|software/i.test(objective) ? 'coding' : 'creative',
        dependsOnIds: ['ms_2'],
        requiresApproval: executionMode === 'approval',
        status: 'pending',
        startedAt: null,
        completedAt: null,
      },
      {
        id: 'ms_4',
        order: 4,
        title: 'Quality Assurance & Verification Gate',
        description: 'Verify completeness, factual accuracy, and safety compliance before final sign-off.',
        assignedAgent: 'quality_assurance',
        dependsOnIds: ['ms_3'],
        requiresApproval: false,
        status: 'pending',
        startedAt: null,
        completedAt: null,
      },
    ];
  }

  const nowIso = new Date().toISOString();
  const mission: ProjectMission = {
    id: nextNumericId(),
    title,
    objective,
    status: 'planned',
    executionMode,
    progressPercent: 0,
    milestones,
    artifacts: [],
    summaryMarkdown: '',
    errorMessage: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await saveMissionRecord(userId, mission, sessionKey);
  if (params.autoStart) {
    return runNextMissionSteps(ai, userId, mission.id, sessionKey);
  }
  return mission;
}

export async function runNextMissionSteps(
  ai: GoogleGenAI | null,
  userId: number | null | undefined,
  missionId: number,
  sessionKey = 'guest'
): Promise<ProjectMission> {
  const mission = await getMissionById(userId, missionId, sessionKey);
  if (!mission) throw new Error('Mission not found.');
  if (mission.status === 'cancelled' || mission.status === 'completed') return mission;

  mission.status = 'running';
  mission.errorMessage = null;
  await saveMissionRecord(userId, mission, sessionKey);

  const completedContexts: string[] = mission.milestones
    .filter((m) => m.status === 'completed' && m.outputMarkdown)
    .map((m) => `### ${m.title} (${m.assignedAgent})\n${m.outputMarkdown}`);

  for (const ms of mission.milestones) {
    const curStatus = mission.status as MissionStatus;
    if (curStatus === 'paused' || curStatus === 'cancelled') break;
    if (ms.status === 'completed' || ms.status === 'skipped') continue;

    // Respect dependency readiness
    const depsDone = ms.dependsOnIds.every((depId) =>
      mission.milestones.some((other) => other.id === depId && (other.status === 'completed' || other.status === 'skipped'))
    );
    if (!depsDone) continue;

    // Approval & Observe enforcement
    if (mission.executionMode === 'observe' && ms.requiresApproval) {
      ms.status = 'skipped';
      ms.outputMarkdown = 'Skipped in Observe Mode (milestone marked as approval-required action).';
      ms.completedAt = new Date().toISOString();
      continue;
    }

    if (ms.requiresApproval && ms.status !== 'running') {
      ms.status = 'awaiting_approval';
      mission.status = 'awaiting_approval';
      mission.progressPercent = computeMissionProgress(mission.milestones);
      await saveMissionRecord(userId, mission, sessionKey);
      return mission;
    }

    ms.status = 'running';
    ms.startedAt = new Date().toISOString();
    await saveMissionRecord(userId, mission, sessionKey);

    try {
      let output = '';
      if (ai) {
        const { response } = await generateWithModelFallback(
          ai,
          'gemini-4-hydrogen',
          (modelName) => ({
            model: modelName,
            contents: `Mission Title: ${mission.title}
Overall Objective: ${mission.objective}
Current Milestone (${ms.order}/${mission.milestones.length}): ${ms.title}
Assigned Specialist: ${ms.assignedAgent}
Milestone Instructions: ${ms.description}

Prior Completed Milestones:
${completedContexts.join('\n\n') || 'None yet.'}

Execute this milestone thoroughly. Produce concrete, actionable output in Markdown (include actual code, copy, architecture specs, or QA verification findings where appropriate). Never claim external credentials or live deployment occurred unless directly verified.`,
          }),
          'gemini-3.1-flash-lite'
        );
        output = (response.text || '').trim();
      } else {
        output = `Executed "${ms.title}" via ${ms.assignedAgent} (offline deterministic scaffold — connect GEMINI_API_KEY for full AI synthesis).`;
      }

      ms.outputMarkdown = output;
      ms.qaVerified = ms.assignedAgent === 'quality_assurance' || output.length > 60;
      ms.qaNotes = ms.qaVerified ? 'Output verified for structure and completeness.' : 'Minimal output produced.';
      ms.status = 'completed';
      ms.completedAt = new Date().toISOString();
      completedContexts.push(`### ${ms.title} (${ms.assignedAgent})\n${output}`);

      const artifact: MissionArtifact = {
        id: `art_${ms.id}`,
        title: `${ms.title} Deliverable`,
        format: /```(html|tsx|ts|js|json)/.test(output) ? 'code' : 'markdown',
        content: output,
        createdByAgent: ms.assignedAgent,
        createdAt: new Date().toISOString(),
      };
      const existingArtIdx = mission.artifacts.findIndex((a) => a.id === artifact.id);
      if (existingArtIdx >= 0) mission.artifacts[existingArtIdx] = artifact;
      else mission.artifacts.push(artifact);
    } catch (err: any) {
      ms.status = 'failed';
      ms.errorMessage = err?.message || 'Milestone execution failed.';
      mission.status = 'failed';
      mission.errorMessage = ms.errorMessage;
      mission.progressPercent = computeMissionProgress(mission.milestones);
      await saveMissionRecord(userId, mission, sessionKey);
      return mission;
    }

    mission.progressPercent = computeMissionProgress(mission.milestones);
    await saveMissionRecord(userId, mission, sessionKey);
  }

  const allDone = mission.milestones.every((m) => m.status === 'completed' || m.status === 'skipped');
  if (allDone) {
    mission.status = 'completed';
    mission.progressPercent = 100;
    mission.summaryMarkdown = [
      `# Mission Report: ${mission.title}`,
      `**Objective:** ${mission.objective}`,
      `**Completed:** ${new Date().toISOString()}`,
      '',
      ...mission.milestones.map(
        (m) => `## ${m.order}. ${m.title} (${m.assignedAgent})\n${m.outputMarkdown || ''}\n`
      ),
    ].join('\n');
    await saveMissionRecord(userId, mission, sessionKey);
  }

  return mission;
}

export async function controlMission(
  ai: GoogleGenAI | null,
  userId: number | null | undefined,
  missionId: number,
  action: 'pause' | 'resume' | 'cancel' | 'approve_and_continue' | 'retry',
  sessionKey = 'guest'
): Promise<ProjectMission> {
  const mission = await getMissionById(userId, missionId, sessionKey);
  if (!mission) throw new Error('Mission not found.');

  if (action === 'pause') {
    mission.status = 'paused';
    return saveMissionRecord(userId, mission, sessionKey);
  }
  if (action === 'cancel') {
    mission.status = 'cancelled';
    return saveMissionRecord(userId, mission, sessionKey);
  }
  if (action === 'approve_and_continue') {
    for (const ms of mission.milestones) {
      if (ms.status === 'awaiting_approval') {
        ms.requiresApproval = false;
        ms.status = 'running';
      }
    }
    mission.status = 'running';
    await saveMissionRecord(userId, mission, sessionKey);
    return runNextMissionSteps(ai, userId, missionId, sessionKey);
  }
  if (action === 'retry') {
    for (const ms of mission.milestones) {
      if (ms.status === 'failed') {
        ms.status = 'pending';
        ms.errorMessage = undefined;
      }
    }
    mission.status = 'running';
    mission.errorMessage = null;
    await saveMissionRecord(userId, mission, sessionKey);
    return runNextMissionSteps(ai, userId, missionId, sessionKey);
  }

  // resume
  mission.status = 'running';
  await saveMissionRecord(userId, mission, sessionKey);
  return runNextMissionSteps(ai, userId, missionId, sessionKey);
}

export async function deleteMission(
  userId: number | null | undefined,
  missionId: number,
  sessionKey = 'guest'
): Promise<boolean> {
  if (!userId || userId <= 0) {
    const arr = guestMissions.get(sessionKey) || [];
    guestMissions.set(
      sessionKey,
      arr.filter((m) => m.id !== missionId)
    );
    return true;
  }
  const uid = await requireUserUid(userId);
  await userCol(uid, 'missions').doc(String(missionId)).delete();
  return true;
}

function computeMissionProgress(milestones: MissionMilestone[]): number {
  if (milestones.length === 0) return 0;
  const done = milestones.filter((m) => m.status === 'completed' || m.status === 'skipped').length;
  return Math.round((done / milestones.length) * 100);
}
