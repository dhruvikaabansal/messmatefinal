/**
 * demoService.js — a throwaway account for people who just want to look around.
 *
 * Every visitor gets a private demo campus with its own sample people. Sharing
 * one campus would be simpler, but a sample person can only be matched once per
 * slot, so the second visitor would find an empty deck, and strangers would end
 * up matched with each other. Colleges are already the isolation boundary, so
 * a unique one is all it takes to keep demos away from real students.
 */

const crypto = require("crypto");
const bcrypt = require("bcryptjs");

const User = require("../models/User");
const Preference = require("../models/Preference");
const UserSlotState = require("../models/UserSlotState");
const Like = require("../models/Like");
const Match = require("../models/Match");
const Community = require("../models/Community");
const Message = require("../models/Message");
const { nextOpenSlot, buildSlotId } = require("../utils/slotUtils");

const DEMO_DOMAIN = "demo.messmate.test";
const DEMO_LIFETIME_MS = 24 * 60 * 60 * 1000;
const DEMO_COLLEGE_PREFIX = "demo campus";

const isDemoEnabled = () => process.env.DEMO_LOGIN !== "off";

const GUEST = {
  name: "Demo Guest",
  birthday: new Date("2004-05-14"),
  gender: "prefer not to say",
  interests: ["coding", "filter coffee", "badminton", "indie music"],
  bio: "Just looking around. Say hi if you're free for a meal.",
};

const SAMPLE_PEOPLE = [
  { name: "Meera Nair", gender: "female", birthday: new Date("2004-02-11"), interests: ["coding", "filter coffee", "poetry"], foodPreference: "veg", personalityType: "ambivert", bio: "Runs on filter coffee and last-minute submissions.", likesGuest: true },
  { name: "Kabir Sethi", gender: "male", birthday: new Date("2003-08-21"), interests: ["badminton", "gym", "street food"], foodPreference: "non-veg", personalityType: "extrovert", bio: "Will walk fifteen minutes for better chai. Every time.", likesGuest: true },
  { name: "Ananya Iyer", gender: "female", birthday: new Date("2005-01-09"), interests: ["indie music", "photography", "baking"], foodPreference: "veg", personalityType: "introvert", bio: "New here and tired of eating with my laptop." },
  { name: "Rohan Das", gender: "male", birthday: new Date("2004-11-30"), interests: ["coding", "chess", "startups"], foodPreference: "non-veg", personalityType: "ambivert", bio: "Ask me about my project and I will not stop talking." },
  { name: "Zoya Khan", gender: "female", birthday: new Date("2003-06-17"), interests: ["debate", "reading", "filter coffee"], foodPreference: "non-veg", personalityType: "extrovert", bio: "Mostly here for the food, staying for the company." },
  { name: "Arjun Reddy", gender: "male", birthday: new Date("2004-09-03"), interests: ["football", "gaming", "hip hop"], foodPreference: "non-veg", personalityType: "extrovert", bio: "Looking for someone to argue about football with." },
];

/** Create one guest, their sample campus and an open table. Returns the guest. */
const createDemoGuest = async () => {
  const tag = crypto.randomBytes(5).toString("hex");
  const college = `${DEMO_COLLEGE_PREFIX} ${tag}`;
  const slot = nextOpenSlot();
  const slotId = buildSlotId(slot.mealDate, slot.mealTime);

  // Nobody ever types this password. The guest is signed in by token, and the
  // sample people cannot be signed in to at all.
  const password = await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 10);

  const account = (person, handle) => ({
    ...person,
    email: `${handle}.${tag}@${DEMO_DOMAIN}`,
    password,
    college,
    lastActiveAt: new Date(),
  });

  const [guest, ...people] = await User.insertMany([
    account(GUEST, "guest"),
    ...SAMPLE_PEOPLE.map(({ likesGuest: _likesGuest, ...p }, i) => account(p, `sample${i}`)),
  ]);

  await Preference.insertMany(
    [guest, ...people].map((u) => ({
      user: u._id,
      mealTime: slot.mealTime,
      mealDate: slot.mealDate,
      preferredGender: "any",
      openTo: "both",
      groupSize: 4,
      isAvailable: true,
    }))
  );

  // Two people have already said yes, so accepting them shows a real match.
  await Like.insertMany(
    people
      .filter((_, i) => SAMPLE_PEOPLE[i].likesGuest)
      .map((u) => ({ fromUser: u._id, toUser: guest._id, slotId, status: "pending" }))
  );

  const seated = people.slice(-2);
  const table = await Community.create({
    name: "Late table, loud opinions",
    slotId,
    mealTime: slot.mealTime,
    mealDate: slot.mealDate,
    college,
    description: "Sample table. Come sit down.",
    venue: "Mess 2, near the window",
    interests: ["football", "debate"],
    maxMembers: 4,
    createdBy: seated[0]._id,
    members: seated.map((u) => u._id),
  });
  await UserSlotState.insertMany(
    seated.map((u) => ({
      userId: u._id,
      slotId,
      state: "in_community",
      communityId: table._id,
    }))
  );

  return guest;
};

/** Delete demo accounts older than a day, and everything they touched. */
const purgeExpiredDemos = async (now = Date.now()) => {
  const expired = await User.find({
    email: new RegExp(`@${DEMO_DOMAIN.replace(/\./g, "\\.")}$`),
    createdAt: { $lt: new Date(now - DEMO_LIFETIME_MS) },
  })
    .select("_id")
    .lean();
  if (expired.length === 0) return 0;

  const ids = expired.map((u) => u._id);
  const [matches, tables] = await Promise.all([
    Match.find({ users: { $in: ids } }).select("_id").lean(),
    Community.find({ createdBy: { $in: ids } }).select("_id").lean(),
  ]);
  const threads = [...matches, ...tables].map((t) => t._id);

  await Promise.all([
    Message.deleteMany({ threadId: { $in: threads } }),
    Match.deleteMany({ users: { $in: ids } }),
    Community.deleteMany({ createdBy: { $in: ids } }),
    Like.deleteMany({ $or: [{ fromUser: { $in: ids } }, { toUser: { $in: ids } }] }),
    UserSlotState.deleteMany({ userId: { $in: ids } }),
    Preference.deleteMany({ user: { $in: ids } }),
  ]);
  // Accounts last: if anything above fails, the next run finds them again.
  await User.deleteMany({ _id: { $in: ids } });
  return ids.length;
};

module.exports = {
  createDemoGuest,
  purgeExpiredDemos,
  isDemoEnabled,
  DEMO_COLLEGE_PREFIX,
  DEMO_LIFETIME_MS,
};
