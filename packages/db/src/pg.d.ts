declare module 'pg' {
  export class Client {
    public constructor(config: { connectionString: string });
    public connect(): Promise<void>;
    public query(queryText: string): Promise<unknown>;
    public end(): Promise<void>;
  }
}
