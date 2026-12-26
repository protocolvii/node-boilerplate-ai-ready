export { codes } from './codes.js';

export class AppError extends Error {
  constructor({ http, errcode, message }, title = '', options) {
    super(title + message, options);
    this.statusCode = http;
    this.errcode = errcode;
  }
}
