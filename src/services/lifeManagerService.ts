import { GoogleGenAI, Type } from '@google/genai';
import { nextNumericId, requireUserUid, toDate, userCol } from '../lib/firestore.ts';
import { generateWithModelFallback } from './geminiResilience.ts';
import { listCalendarEvents } from './googleWorkspaceService.ts';
import type { DailyWeeklyPlan, HabitItem, LifeGoal } from '../types/database.ts';

const guestGoals = new Map<string, LifeGoal[]>();
const guestHabits = new Map<string, HabitItem[]>();

function mapGoal(raw: Record<string, any>): LifeGoal {
  return {
    id: Number(raw.id),
    title: String(raw.title || ''),
    description: String(raw.description || ''),
    category: String(raw.category || 'Personal'),
    targetDate: String(raw.targetDate || ''),
    progressPercent: Number(raw.progressPercent || 0),
    status: (raw.status || 'active') as LifeGoal['status'],
    createdAt: raw.createdAt ? toDate(raw.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: raw.updatedAt ? toDate(raw.updatedAt).toISOString() : new Date().toISOString(),
  };
}

function mapHabit(raw: Record<string, any>): HabitItem {
  return {
    id: Number(raw.id),
    name: String(raw.name || ''),
    cadence: (raw.cadence || 'daily') as HabitItem['cadence'],
    streakCount: Number(raw.streakCount || 0),
    lastCompletedDate: raw.lastCompletedDate ? String(raw.lastCompletedDate) : null,
    createdAt: raw.createdAt ? toDate(raw.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: raw.updatedAt ? toDate(raw.updatedAt).toISOString() : new Date().toISOString(),
  };
}

export async function getLifeOverview(userId: number | null | undefined, sessionKey = 'guest') {
  if (!userId || userId <= 0) {
    return {
      goals: guestGoals.get(sessionKey) || [],
      habits: guestHabits.get(sessionKey) || [],
    };
  }
  const uid = await requireUserUid(userId);
  const [gSnap, hSnap] = await Promise.all([userCol(uid, 'lifeGoals').get(), userCol(uid, 'habits').get()]);
  return {
    goals: gSnap.docs.map((d) => mapGoal(d.data())).sort((a, b) => b.id - a.id),
    habits: hSnap.docs.map((d) => mapHabit(d.data())).sort((a, b) => b.id - a.id),
  };
}

export async function createLifeGoal(
  userId: number | null | undefined,
  input: { title: string; description?: string; category?: string; targetDate?: string },
  sessionKey = 'guest'
): Promise<LifeGoal> {
  const title = String(input.title || '').trim().slice(0, 240);
  if (!title) throw new Error('Goal title is required.');
  const now = new Date();
  const goal: LifeGoal = {
    id: nextNumericId(),
    title,
    description: String(input.description || '').slice(0, 2000),
    category: String(input.category || 'Personal').slice(0, 80),
    targetDate: String(input.targetDate || '').slice(0, 64),
    progressPercent: 0,
    status: 'active',
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  if (!userId || userId <= 0) {
    const arr = guestGoals.get(sessionKey) || [];
    arr.unshift(goal);
    guestGoals.set(sessionKey, arr);
    return goal;
  }

  const uid = await requireUserUid(userId);
  await userCol(uid, 'lifeGoals')
    .doc(String(goal.id))
    .set({ ...goal, uid, createdAt: now, updatedAt: now });
  return goal;
}

export async function updateLifeGoal(
  userId: number | null | undefined,
  goalId: number,
  updates: Partial<{ progressPercent: number; status: LifeGoal['status']; title: string }>,
  sessionKey = 'guest'
): Promise<LifeGoal | null> {
  const progress =
    typeof updates.progressPercent === 'number'
      ? Math.min(100, Math.max(0, Math.round(updates.progressPercent)))
      : undefined;

  if (!userId || userId <= 0) {
    const arr = guestGoals.get(sessionKey) || [];
    const target = arr.find((g) => g.id === goalId);
    if (!target) return null;
    if (progress !== undefined) target.progressPercent = progress;
    if (updates.status) target.status = updates.status;
    if (updates.title) target.title = updates.title.slice(0, 240);
    target.updatedAt = new Date().toISOString();
    return target;
  }

  const uid = await requireUserUid(userId);
  const ref = userCol(uid, 'lifeGoals').doc(String(goalId));
  const snap = await ref.get();
  if (!snap.exists) return null;
  const patch: Record<string, any> = { updatedAt: new Date() };
  if (progress !== undefined) patch.progressPercent = progress;
  if (updates.status && ['active', 'completed', 'paused'].includes(updates.status)) patch.status = updates.status;
  if (updates.title) patch.title = updates.title.slice(0, 240);
  await ref.set(patch, { merge: true });
  const fresh = await ref.get();
  return mapGoal(fresh.data() || {});
}

export async function deleteLifeGoal(userId: number | null | undefined, goalId: number, sessionKey = 'guest') {
  if (!userId || userId <= 0) {
    guestGoals.set(
      sessionKey,
      (guestGoals.get(sessionKey) || []).filter((g) => g.id !== goalId)
    );
    return true;
  }
  const uid = await requireUserUid(userId);
  await userCol(uid, 'lifeGoals').doc(String(goalId)).delete();
  return true;
}

export async function createHabit(
  userId: number | null | undefined,
  input: { name: string; cadence?: 'daily' | 'weekly' },
  sessionKey = 'guest'
): Promise<HabitItem> {
  const name = String(input.name || '').trim().slice(0, 200);
  if (!name) throw new Error('Habit name is required.');
  const now = new Date();
  const habit: HabitItem = {
    id: nextNumericId(),
    name,
    cadence: input.cadence === 'weekly' ? 'weekly' : 'daily',
    streakCount: 0,
    lastCompletedDate: null,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  if (!userId || userId <= 0) {
    const arr = guestHabits.get(sessionKey) || [];
    arr.unshift(habit);
    guestHabits.set(sessionKey, arr);
    return habit;
  }
  const uid = await requireUserUid(userId);
  await userCol(uid, 'habits')
    .doc(String(habit.id))
    .set({ ...habit, uid, createdAt: now, updatedAt: now });
  return habit;
}

export async function checkInHabit(
  userId: number | null | undefined,
  habitId: number,
  sessionKey = 'guest'
): Promise<HabitItem | null> {
  const today = new Date().toISOString().split('T')[0];

  if (!userId || userId <= 0) {
    const arr = guestHabits.get(sessionKey) || [];
    const h = arr.find((x) => x.id === habitId);
    if (!h) return null;
    if (h.lastCompletedDate !== today) {
      h.streakCount += 1;
      h.lastCompletedDate = today;
      h.updatedAt = new Date().toISOString();
    }
    return h;
  }

  const uid = await requireUserUid(userId);
  const ref = userCol(uid, 'habits').doc(String(habitId));
  const snap = await ref.get();
  if (!snap.exists) return null;
  const h = mapHabit(snap.data() || {});
  if (h.lastCompletedDate !== today) {
    const nextStreak = h.streakCount + 1;
    await ref.set({ streakCount: nextStreak, lastCompletedDate: today, updatedAt: new Date() }, { merge: true });
    h.streakCount = nextStreak;
    h.lastCompletedDate = today;
  }
  return h;
}

export async function deleteHabit(userId: number | null | undefined, habitId: number, sessionKey = 'guest') {
  if (!userId || userId <= 0) {
    guestHabits.set(
      sessionKey,
      (guestHabits.get(sessionKey) || []).filter((h) => h.id !== habitId)
    );
    return true;
  }
  const uid = await requireUserUid(userId);
  await userCol(uid, 'habits').doc(String(habitId)).delete();
  return true;
}

export async function generateDailyOrWeeklyPlan(
  ai: GoogleGenAI | null,
  userId: number | null | undefined,
  params: {
    horizon: 'daily' | 'weekly';
    directive?: string;
    workspaceAccessToken?: string | null;
    clientTasks?: Array<{ title: string; priority: string; dueDate: string }>;
  },
  sessionKey = 'guest'
): Promise<DailyWeeklyPlan> {
  const overview = await getLifeOverview(userId, sessionKey);
  let calendarEvents: Array<{ summary: string; start: string }> = [];
  let calendarSynced = false;

  if (params.workspaceAccessToken && userId && userId > 0) {
    try {
      const evs = await listCalendarEvents(userId, params.workspaceAccessToken, { maxResults: 12 });
      calendarSynced = true;
      calendarEvents = (Array.isArray(evs) ? evs : []).map((e) => ({
        summary: String(e.summary || 'Calendar Event'),
        start: String(e.start || ''),
      }));
    } catch {
      calendarSynced = false;
    }
  }

  const activeGoals = overview.goals.filter((g) => g.status === 'active');
  const habits = overview.habits;
  const tasks = params.clientTasks || [];

  if (ai) {
    try {
      const { response } = await generateWithModelFallback(
        ai,
        'gemini-4-hydrogen',
        (m) => ({
          model: m,
          contents: `Build a practical ${params.horizon} life & work execution plan.
User Directive: ${params.directive || `Organize my ${params.horizon} schedule`}
Goals: ${JSON.stringify(activeGoals.slice(0, 6))}
Habits: ${JSON.stringify(habits.slice(0, 8))}
Tasks: ${JSON.stringify(tasks.slice(0, 8))}
Google Calendar Events: ${JSON.stringify(calendarEvents)}

Return structured scheduleMarkdown and prioritized time blocks.`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                scheduleMarkdown: { type: Type.STRING },
                blocks: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      time: { type: Type.STRING },
                      focus: { type: Type.STRING },
                      source: { type: Type.STRING },
                      priority: { type: Type.STRING },
                    },
                    required: ['time', 'focus', 'source', 'priority'],
                  },
                },
              },
              required: ['scheduleMarkdown', 'blocks'],
            },
          },
        }),
        'gemini-3.1-flash-lite'
      );
      const parsed = JSON.parse(response.text || '{}');
      return {
        horizon: params.horizon,
        generatedAt: new Date().toISOString(),
        scheduleMarkdown: String(parsed.scheduleMarkdown || 'Structured plan ready.'),
        blocks: Array.isArray(parsed.blocks)
          ? parsed.blocks.slice(0, 12).map((b: any) => ({
              time: String(b.time || '09:00'),
              focus: String(b.focus || ''),
              source: (['goal', 'task', 'habit', 'calendar', 'routine'].includes(b.source) ? b.source : 'routine') as any,
              priority: String(b.priority || 'medium'),
            }))
          : [],
        calendarSynced,
      };
    } catch {
      // Deterministic plan fallback
    }
  }

  const blocks = [
    ...calendarEvents.slice(0, 4).map((e) => ({
      time: e.start.slice(11, 16) || 'Scheduled',
      focus: e.summary,
      source: 'calendar' as const,
      priority: 'high',
    })),
    ...tasks.slice(0, 4).map((t, i) => ({
      time: `${9 + i * 2}:00`,
      focus: t.title,
      source: 'task' as const,
      priority: t.priority,
    })),
    ...habits.slice(0, 2).map((h) => ({
      time: 'Evening',
      focus: `Habit check-in: ${h.name}`,
      source: 'habit' as const,
      priority: 'medium',
    })),
  ];

  return {
    horizon: params.horizon,
    generatedAt: new Date().toISOString(),
    scheduleMarkdown: `## ${params.horizon === 'daily' ? 'Daily' : 'Weekly'} Life Schedule\n${
      blocks.length > 0
        ? blocks.map((b) => `- **${b.time}** — ${b.focus} (${b.source})`).join('\n')
        : '- Add goals, habits, or tasks to generate a personalized schedule.'
    }`,
    blocks,
    calendarSynced,
  };
}
