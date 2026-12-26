export async function credentials(db, username) {
  return (
    await db.query(
      'SELECT id,password_hash,is_enabled FROM app.users WHERE username=$1 AND is_del=0',
      [username]
    )
  ).rows[0];
}

export async function lockUser(client, id) {
  return (
    await client.query(
      'SELECT id,user_type,password_hash FROM app.users WHERE id=$1 AND is_del=0 AND is_enabled=1 FOR UPDATE',
      [id]
    )
  ).rows[0];
}

export async function profile(db, id) {
  return (
    await db.query(
      'SELECT id,username,uuid,mobile,last_login_time,host(last_login_ip) AS last_login_ip,user_type FROM app.users WHERE id=$1 AND is_del=0 AND is_enabled=1',
      [id]
    )
  ).rows[0];
}

export function markLogin(client, id, ip) {
  return client.query(
    'UPDATE app.users SET last_login_time=clock_timestamp(),last_login_ip=$2,updated_at=clock_timestamp() WHERE id=$1',
    [id, ip]
  );
}
export function setPassword(client, id, hash) {
  return client.query(
    'UPDATE app.users SET password_hash=$2,updated_at=clock_timestamp() WHERE id=$1',
    [id, hash]
  );
}
export async function initialize(client, name, hash) {
  await client.query('LOCK TABLE app.users IN SHARE ROW EXCLUSIVE MODE');
  return client.query(
    'INSERT INTO app.users(username,password_hash,user_type) SELECT $1,$2,10 WHERE NOT EXISTS(SELECT FROM app.users WHERE user_type=10 AND is_del=0)',
    [name, hash]
  );
}
