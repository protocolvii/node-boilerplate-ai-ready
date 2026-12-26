import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { validationError } from './errors.js';

const strict = { keywords: ['example', 'x-note'] };
export function createCompiler() {
  const ajv = new Ajv2020({
    strict: true,
    coerceTypes: false,
    useDefaults: false,
    removeAdditional: false,
    allErrors: false,
    verbose: true,
    ownProperties: true
  });
  for (const name of strict.keywords) ajv.addKeyword(name);
  addFormats(ajv, ['uuid', 'date', 'date-time', 'email']);
  return ({ schema }) => {
    const validate = ajv.compile(schema);
    if (validate.$async) throw new Error('请求 Schema 必须同步校验');
    return data => (validate(data) ? true : { error: validationError(validate.errors, schema) });
  };
}
