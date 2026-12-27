import { fields } from '../../lib/validation/schemas.js';

export const hello = { querystring: fields({}) };
export const helloResponse = fields({ msg: { type: 'string' } });
