import { neon } from "@neondatabase/serverless";

let query;
// Tests and the local preview plug in their own Postgres here.
export const useDatabase = run => { query = run; };
// sql`select ... ${value}` returns rows; values are always sent separately, never pasted into the query.
export const sql = (parts, ...values) => (query ??= neon(process.env.DATABASE_URL))(parts, ...values);
