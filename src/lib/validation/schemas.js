export const email = { type: 'string', format: 'email' };
export const password = title => ({ type: 'string', title, minLength: 1, maxLength: 1024 });
export const fields = properties => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false
});
