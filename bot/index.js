import 'dotenv/config';
import {
  Client,
  GatewayIntentBits,
  ActivityType,
  REST,
  Routes,
  SlashCommandBuilder,
  EmbedBuilder,
} from 'discord.js';

const TOKEN = process.env.DISCORD_BOT_TOKEN;
const CLIENT_ID = process.env.DISCORD_CLIENT_ID;
const GUILD_ID = process.env.DISCORD_GUILD_ID || '1581554869016207542';
const API_URL = process.env.API_URL || 'https://getprimecode.pages.dev/api/stats';

if (!TOKEN || !CLIENT_ID) {
  console.error('Missing DISCORD_BOT_TOKEN or DISCORD_CLIENT_ID in .env');
  process.exit(1);
}

async function fetchStats() {
  const res = await fetch(API_URL, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Stats API returned HTTP ${res.status}`);
  return res.json();
}

const commands = [
  new SlashCommandBuilder()
    .setName('stats')
    .setDescription('Show live Prime Code app users, downloads, and JACK AI server stats'),
  new SlashCommandBuilder()
    .setName('verify')
    .setDescription('Get the Prime Code Discord verification link'),
].map(c => c.toJSON());

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
});

async function updatePresence() {
  try {
    const data = await fetchStats();
    const totalUsers = data?.status?.totalAppUsers ?? 0;
    const serverMembers = data?.status?.serverMembers ?? 0;
    client.user?.setPresence({
      status: 'online',
      activities: [
        {
          name: `${totalUsers} app users · ${serverMembers} members`,
          type: ActivityType.Watching,
        },
      ],
    });
  } catch (err) {
    console.warn('[presence] failed to fetch stats:', err?.message || err);
  }
}

client.once('ready', async () => {
  console.log(`[primecode-bot] Logged in as ${client.user.tag}`);

  try {
    const rest = new REST({ version: '10' }).setToken(TOKEN);
    await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands });
    console.log(`[primecode-bot] Registered /stats and /verify in guild ${GUILD_ID}`);
  } catch (err) {
    console.error('[primecode-bot] Failed to register slash commands:', err);
  }

  await updatePresence();
  setInterval(updatePresence, 60_000);
});

client.on('interactionCreate', async interaction => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === 'stats') {
    await interaction.deferReply();
    try {
      const data = await fetchStats();
      const st = data?.status || {};
      const desktop = data?.downloads?.find(d => d.id === 'desktop');

      const embed = new EmbedBuilder()
        .setTitle('Prime Code — Live Stats')
        .setURL('https://getprimecode.pages.dev')
        .setColor(0x5eead4)
        .addFields(
          { name: 'Total App Users', value: String(st.totalAppUsers ?? 0), inline: true },
          { name: 'JACK AI Members', value: String(st.serverMembers ?? 'N/A'), inline: true },
          { name: 'Downloads', value: String(desktop?.downloads ?? 0), inline: true },
          { name: 'Discord Check', value: st.discord || 'Operational', inline: true },
          { name: 'Desktop Sync', value: st.desktopSync || 'Operational', inline: true },
        )
        .setFooter({ text: 'getprimecode.pages.dev' })
        .setTimestamp();

      await interaction.editReply({ embeds: [embed] });
    } catch (err) {
      await interaction.editReply({ content: `Failed to load stats: ${err?.message || 'unknown error'}` });
    }
    return;
  }

  if (interaction.commandName === 'verify') {
    await interaction.reply({
      content: 'Sign in with Discord and verify your JACK AI membership here: https://getprimecode.pages.dev/login',
      ephemeral: true,
    });
  }
});

client.login(TOKEN);
