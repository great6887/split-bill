// Thin helper over the D1 binding (env.DB). The simulator supplies a node:sqlite-backed object with the same shape.
export class Db {
  constructor(d1) { this.d1 = d1; }
  prep(sql, ...args) { return this.d1.prepare(sql).bind(...args); }
  async all(sql, ...args) { return (await this.prep(sql, ...args).all()).results; }
  first(sql, ...args) { return this.prep(sql, ...args).first(); }
  batch(stmts) { return this.d1.batch(stmts); }   // one atomic transaction
}
