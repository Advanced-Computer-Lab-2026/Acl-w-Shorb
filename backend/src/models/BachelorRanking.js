/**
 * Sprint 3 B6 (Bachleor.md): a student's ordered topic choices for a cycle (topics[0] = first choice).
 * Saved whole on every save; may be incomplete (fewer than the cycle's rankCount).
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ObjectId, baseOptions } from './_shared.js';

const { Schema } = mongoose;

const bachelorRankingSchema = new Schema(
  {
    cycle: { type: ObjectId, ref: 'BachelorCycle', required: true },
    student: { type: ObjectId, ref: 'User', required: true },
    topics: {
      type: [{ type: ObjectId, ref: 'BachelorTopic' }],
      validate: [
        { validator: (v) => v.length <= E.BACHELOR_LIMITS.MAX_RANK_COUNT, message: `At most ${E.BACHELOR_LIMITS.MAX_RANK_COUNT} topics can be ranked` },
        { validator: (v) => new Set(v.map(String)).size === v.length, message: 'A topic can be ranked only once' },
      ],
    },
  },
  baseOptions,
);

bachelorRankingSchema.index({ cycle: 1, student: 1 }, { unique: true, name: 'one_ranking_per_cycle' });
bachelorRankingSchema.index({ topics: 1 });

export default mongoose.model('BachelorRanking', bachelorRankingSchema);
