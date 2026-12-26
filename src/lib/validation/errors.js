import { AppError, codes } from '../error/index.js';

const keywords = new Map();
for (const [definition, names] of [
  [codes.PARAM_REQUIRED, 'required dependentRequired'],
  [codes.PARAM_INVALID, 'type'],
  [
    codes.PARAM_OUT_OF_RANGE,
    'minimum maximum exclusiveMinimum exclusiveMaximum multipleOf enum const uniqueItems'
  ],
  [codes.PARAM_FORMAT_INVALID, 'format pattern'],
  [codes.PARAM_LENGTH_INVALID, 'minLength maxLength minItems maxItems minProperties maxProperties'],
  [codes.PARAM_UNKNOWN, 'additionalProperties unevaluatedProperties']
]) {
  for (const name of names.split(' ')) keywords.set(name, definition);
}

function describe(error, root) {
  const { keyword, instancePath, params, parentSchema, data } = error;
  let schema = root;
  let required = false;
  for (const part of instancePath.split('/').slice(1)) {
    const key = part.replaceAll('~1', '/').replaceAll('~0', '~');
    required = schema?.required?.includes(key);
    schema = schema?.properties?.[key] ?? schema?.prefixItems?.[key] ?? schema?.items;
  }
  let definition = keywords.get(keyword) ?? codes.PARAM_STRUCTURE_INVALID;
  if (required && data === '' && keyword === 'minLength') definition = codes.PARAM_REQUIRED;
  const missing = params.missingProperty;
  const title =
    missing !== undefined
      ? parentSchema.properties?.[missing]?.title
      : (parentSchema?.title ?? schema?.title);
  return { definition, title: title ?? '参数', path: instancePath, missing };
}

export function validationError(errors, root) {
  // 分支给出不同原因或字段时，只报告外层组合约束。
  const details = errors.map(error => describe(error, root));
  const concrete = details.filter(item => item.definition !== codes.PARAM_STRUCTURE_INVALID);
  const first = concrete[0];
  const selected =
    first &&
    concrete.every(
      item =>
        item.definition === first.definition &&
        item.path === first.path &&
        item.missing === first.missing &&
        item.title === first.title
    )
      ? first
      : details.at(-1);
  return new AppError(selected.definition, selected.title);
}
