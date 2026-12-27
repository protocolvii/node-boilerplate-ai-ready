import pkg from '../../../package.json' with { type: 'json' };

export function name() {
  return pkg.name;
}
