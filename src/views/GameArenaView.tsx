import React, { useCallback, useEffect, useState } from 'react';
import { OrbitalSentinelGame, GameScoreEntry } from '../components/three/OrbitalSentinelGame';

interface GameArenaViewProps {
  playerName?: string;
  getIdToken?: () => Promise<string | null>;
  onNotify?: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
}

const LOCAL_SCORES_KEY = 'sheikh_ai_orbital_sentinel_scores_v1';

export const GameArenaView: React.FC<GameArenaViewProps> = ({
  playerName = 'Commander',
  getIdToken,
  onNotify,
}) => {
  const [highScores, setHighScores] = useState<GameScoreEntry[]>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_SCORES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const loadScores = useCallback(async () => {
    try {
      const headers: Record<string, string> = {};
      const token = await getIdToken?.();
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/api/game/scores', { headers });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.scores) && data.scores.length > 0) {
          setHighScores(data.scores);
        }
      }
    } catch {}
  }, [getIdToken]);

  useEffect(() => {
    loadScores();
  }, [loadScores]);

  const handleSubmitScore = useCallback(
    async (payload: { score: number; wave: number; outcome: 'victory' | 'defeat' }) => {
      const localRecord: GameScoreEntry = {
        id: `local_${Date.now()}`,
        playerName,
        score: payload.score,
        wave: payload.wave,
        outcome: payload.outcome,
        createdAt: new Date().toISOString(),
      };

      setHighScores((prev) => {
        const merged = [localRecord, ...prev].sort((a, b) => b.score - a.score).slice(0, 15);
        try {
          localStorage.setItem(LOCAL_SCORES_KEY, JSON.stringify(merged));
        } catch {}
        return merged;
      });

      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        const token = await getIdToken?.();
        if (token) headers.Authorization = `Bearer ${token}`;
        await fetch('/api/game/scores', {
          method: 'POST',
          headers,
          body: JSON.stringify({ ...payload, playerName }),
        });
        await loadScores();
        if (payload.outcome === 'victory') {
          onNotify?.('Orbital Sentinel', `Sector secured with ${payload.score.toLocaleString()} pts!`, 'success');
        }
      } catch {}
    },
    [playerName, getIdToken, loadScores, onNotify]
  );

  return (
    <div className="w-full">
      <OrbitalSentinelGame
        playerName={playerName}
        highScores={highScores}
        onSubmitScore={handleSubmitScore}
      />
    </div>
  );
};
