export function audit(db, event, ip, id = null, sid = null) {
  return db.query(
    'INSERT INTO app.authorizations_logs(event,client_ip,user_id,auth_uuid) VALUES($1,$2,$3,$4)',
    [event, ip, id, sid]
  );
}

function values(id, { sid, access, refresh }) {
  return [id, sid, access.jti, access.exp, refresh.jti, refresh.exp];
}

export async function insert(client, id, pair) {
  return (
    await client.query(
      `INSERT INTO app.authorizations(user_id,uuid,access_jti,access_exp,refresh_jti,refresh_exp)
 VALUES($1,$2,$3,to_timestamp($4),$5,to_timestamp($6)) RETURNING created_at,updated_at`,
      values(id, pair)
    )
  ).rows[0];
}

export async function rotate(client, id, pair, jti) {
  return (
    await client.query(
      `UPDATE app.authorizations
 SET access_jti=$3,access_exp=to_timestamp($4),refresh_jti=$5,refresh_exp=to_timestamp($6),updated_at=clock_timestamp()
 WHERE user_id=$1 AND uuid=$2 AND refresh_jti=$7 AND is_del=0 AND refresh_exp>clock_timestamp()
 RETURNING OLD.user_id,OLD.uuid,OLD.access_jti,OLD.access_exp,NEW.created_at,NEW.updated_at`,
      [...values(id, pair), jti]
    )
  ).rows[0];
}

export async function retire(client, id, sid = null, jti = null) {
  return (
    await client.query(
      `UPDATE app.authorizations SET is_del=1,updated_at=clock_timestamp()
 WHERE user_id=$1 AND is_del=0 AND (($2::uuid IS NULL AND greatest(access_exp,refresh_exp)>clock_timestamp()) OR (uuid=$2 AND access_jti=$3 AND access_exp>clock_timestamp()))
 RETURNING user_id,uuid,access_jti,access_exp`,
      [id, sid, jti]
    )
  ).rows;
}
