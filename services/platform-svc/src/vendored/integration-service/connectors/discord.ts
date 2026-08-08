import pino from "pino";

const logger = pino({ base: { service: "integration-service", connector: "discord" } });

const DISCORD_API = "https://discord.com/api/v10";

export interface DiscordCredentials {
  botToken: string;
  guildId?: string;
}

export async function sendDiscordMessage(
  botToken: string,
  channelId: string,
  content: string,
  embed?: { title?: string; description?: string; color?: number; fields?: Array<{ name: string; value: string; inline?: boolean }> },
): Promise<{ id: string }> {
  const body: Record<string, unknown> = { content };
  if (embed) body.embeds = [embed];

  const res = await fetch(`${DISCORD_API}/channels/${channelId}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bot ${botToken}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Discord API error ${res.status}: ${text}`);
  }

  return res.json() as Promise<{ id: string }>;
}

export async function verifyDiscordBot(botToken: string): Promise<{ ok: boolean; botName?: string; guilds?: Array<{ id: string; name: string }> }> {
  try {
    const me = await fetch(`${DISCORD_API}/users/@me`, {
      headers: { Authorization: `Bot ${botToken}` },
    });
    if (!me.ok) return { ok: false };

    const botUser = (await me.json()) as { id: string; username: string; discriminator?: string };
    const botName = botUser.discriminator && botUser.discriminator !== "0"
      ? `${botUser.username}#${botUser.discriminator}`
      : botUser.username;

    const guildsRes = await fetch(`${DISCORD_API}/users/@me/guilds`, {
      headers: { Authorization: `Bot ${botToken}` },
    });
    const guilds = guildsRes.ok
      ? (await guildsRes.json()) as Array<{ id: string; name: string }>
      : [];

    return { ok: true, botName, guilds };
  } catch (err) {
    logger.error({ err }, "Discord bot verification failed");
    return { ok: false };
  }
}

export async function listGuildChannels(botToken: string, guildId: string): Promise<Array<{ id: string; name: string; type: number }>> {
  const res = await fetch(`${DISCORD_API}/guilds/${guildId}/channels`, {
    headers: { Authorization: `Bot ${botToken}` },
  });
  if (!res.ok) throw new Error(`Failed to list channels: ${res.status}`);
  return res.json() as Promise<Array<{ id: string; name: string; type: number }>>;
}

export async function assignDiscordRole(
  botToken: string,
  guildId: string,
  userId: string,
  roleId: string,
): Promise<void> {
  const res = await fetch(`${DISCORD_API}/guilds/${guildId}/members/${userId}/roles/${roleId}`, {
    method: "PUT",
    headers: { Authorization: `Bot ${botToken}` },
  });
  if (!res.ok) throw new Error(`Failed to assign role: ${res.status}`);
}

export async function listGuildRoles(botToken: string, guildId: string): Promise<Array<{ id: string; name: string; permissions: string }>> {
  const res = await fetch(`${DISCORD_API}/guilds/${guildId}/roles`, {
    headers: { Authorization: `Bot ${botToken}` },
  });
  if (!res.ok) throw new Error(`Failed to list roles: ${res.status}`);
  return res.json() as Promise<Array<{ id: string; name: string; permissions: string }>>;
}

export async function createDiscordChannel(
  botToken: string,
  guildId: string,
  name: string,
  type: number = 0,
  parentId?: string,
): Promise<{ id: string; name: string }> {
  const res = await fetch(`${DISCORD_API}/guilds/${guildId}/channels`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bot ${botToken}`,
    },
    body: JSON.stringify({ name, type, parent_id: parentId }),
  });
  if (!res.ok) throw new Error(`Failed to create channel: ${res.status}`);
  return res.json() as Promise<{ id: string; name: string }>;
}