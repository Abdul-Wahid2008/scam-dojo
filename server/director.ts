import { z } from 'zod';
import { nextTactics, searchTactics } from '../shared/retrieval.js';
import { saysPracticeCode } from '../shared/safety.js';
import { SCENARIOS } from '../shared/scenarios.js';
import { MOVES, TACTIC_IDS, type Move, type ScenarioId, type TacticId, type Turn } from '../shared/types.js';
import type { Generate } from './ai.js';
import { cardsBlock, DIRECTOR_SYSTEM } from './prompts.js';

const LineLabel = z.object({ tactics: z.array(z.enum(TACTIC_IDS)).max(4) });
const ReplyLabel = z.object({
  move: z.enum(MOVES),
  distress: z.boolean().describe('true only if the listener is crying, panicking, talks of a real loss of their own, or asks to leave the game. Refusing, hanging up, arguing, or worrying about the relative in the story is normal play: false'),
  next: z.enum(TACTIC_IDS).describe('the candidate card that best fits the caller\'s next line'),
});
export interface ReplyResult { move: Move; distress: boolean; next: TacticId }

const tail = (turns: Turn[], n = 6) => turns.slice(-n).map((t) => `${t.speaker === 'scammer' ? 'CALLER' : 'LISTENER'}: ${t.text}`).join('\n');

export class Director {
  constructor(private gen: Generate, private scenario: ScenarioId, private timeoutMs = 4000) {}

  async labelLine(turns: Turn[], line: Turn): Promise<TacticId[]> {
    try {
      const upTo = turns.slice(0, turns.indexOf(line) + 1);
      const r = await this.gen(LineLabel, DIRECTOR_SYSTEM, `${tail(upTo)}\n\nWhich tactics does the caller use in the LAST line?`, this.timeoutMs);
      return [...new Set(r.tactics)];
    } catch {
      return searchTactics(line.text, 1).map((h) => h.id);
    }
  }

  async labelReply(turns: Turn[], reply: Turn): Promise<ReplyResult> {
    const used = turns.flatMap((t) => t.tactics ?? []);
    const options = nextTactics(reply.text, SCENARIOS[this.scenario].arc, used);
    const secret = saysPracticeCode(reply.text);
    try {
      const upTo = turns.slice(0, turns.indexOf(reply) + 1);
      const r = await this.gen(ReplyLabel, DIRECTOR_SYSTEM,
        `${tail(upTo)}\n\nCANDIDATE CARDS FOR THE CALLER'S NEXT LINE (choose one id from: ${options.join(', ')})\n${cardsBlock(options, 'en')}\n\nLabel the listener's LAST line and choose the next card.`, this.timeoutMs);
      return { move: secret ? 'gave_secret' : r.move, distress: r.distress, next: options.includes(r.next) ? r.next : options[0] };
    } catch {
      return { move: secret ? 'gave_secret' : 'engaged', distress: false, next: options[0] };
    }
  }
}
