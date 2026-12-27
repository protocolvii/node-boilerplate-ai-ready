import * as model from './model.js';

export function hello() {
  return { msg: 'hello ' + model.name() };
}
