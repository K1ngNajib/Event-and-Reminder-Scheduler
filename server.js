const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const cors = require("cors");
const schedule = require("node-schedule");

const app = express();
app.use(express.json());
app.use(cors());

mongoose
  .connect("mongodb://127.0.0.1:27017/eventScheduler")
  .then(() => {
    console.log("MongoDB Connected");
    ensureAdminUser();
  })
  .catch((err) => console.error(err));

const userSchema = new mongoose.Schema({
  username: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  role: { type: String, enum: ["admin", "user"], default: "user" }
});

const eventSchema = new mongoose.Schema({
  title: { type: String, required: true },
  description: String,
  datetime: { type: Date, required: true },
  location: String,
  category: String,
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" }
});

const reminderSchema = new mongoose.Schema({
  eventId: { type: mongoose.Schema.Types.ObjectId, ref: "Event", required: true },
  reminderDate: { type: Date, required: true },
  message: { type: String, required: true }
});

const User = mongoose.model("User", userSchema);
const Event = mongoose.model("Event", eventSchema, "events");
const Reminder = mongoose.model("Reminder", reminderSchema);

async function ensureAdminUser() {
  const adminEmail = "admin@events.local";
  const adminPassword = "admin12345";
  const existingAdmin = await User.findOne({ email: adminEmail });
  if (!existingAdmin) {
    const hashedPassword = await bcrypt.hash(adminPassword, 10);
    await User.create({
      username: "admin",
      email: adminEmail,
      password: hashedPassword,
      role: "admin"
    });
    console.log("Default admin created: admin@events.local / admin12345");
  }
}

app.post("/register", async (req, res) => {
  try {
    const { username, email, password } = req.body;

    if (!username || !email || !password) {
      return res.status(400).json({ message: "Username, email, and password are required." });
    }

    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      return res.status(400).json({ message: "User already exists" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    await User.create({ username, email, password: hashedPassword, role: "user" });

    res.json({ message: "User registered successfully" });
  } catch (err) {
    res.status(500).json({ message: "Error registering user" });
  }
});

app.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email: email?.toLowerCase() });
    if (!user) {
      return res.status(400).json({ message: "No account found. Please register." });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: "Invalid password" });
    }

    res.json({
      message: "Login successful",
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role
      }
    });
  } catch (err) {
    res.status(500).json({ message: "Error logging in" });
  }
});

app.post("/events", async (req, res) => {
  try {
    const { title, description, date, time, location, category } = req.body;
    const datetime = new Date(`${date}T${time}`);
    if (!title || !date || !time || Number.isNaN(datetime.getTime())) {
      return res.status(400).json({ error: "Title, date, and time are required." });
    }

    const event = new Event({ title, description, datetime, location, category });
    await event.save();
    res.json({ message: "Event created successfully!" });
  } catch (err) {
    res.status(500).json({ error: "Failed to create event" });
  }
});

app.get("/events", async (req, res) => {
  try {
    const { keyword, category, date } = req.query;
    const filter = {};

    if (keyword) filter.title = { $regex: keyword, $options: "i" };
    if (category) filter.category = category;
    if (date) {
      const start = new Date(date);
      const end = new Date(date);
      end.setDate(end.getDate() + 1);
      filter.datetime = { $gte: start, $lt: end };
    }

    const events = await Event.find(filter).sort({ datetime: 1 });
    res.json(events);
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch events" });
  }
});

app.put("/events/:id", async (req, res) => {
  try {
    const { title, description, date, time, location, category } = req.body;
    const datetime = new Date(`${date}T${time}`);
    await Event.findByIdAndUpdate(req.params.id, { title, description, datetime, location, category });
    res.json({ message: "Event updated successfully!" });
  } catch (err) {
    res.status(500).json({ error: "Failed to update event" });
  }
});

app.delete("/events/:id", async (req, res) => {
  try {
    await Event.findByIdAndDelete(req.params.id);
    res.json({ message: "Event deleted successfully!" });
  } catch (err) {
    res.status(500).json({ error: "Failed to delete event" });
  }
});

app.post("/reminders", async (req, res) => {
  try {
    const { eventId, reminderDate, message } = req.body;
    const reminder = new Reminder({ eventId, reminderDate, message });
    await reminder.save();

    schedule.scheduleJob(new Date(reminderDate), () => {
      console.log(`🔔 Reminder: ${message} for Event ID ${eventId}`);
    });

    res.json({ message: "Reminder scheduled successfully!" });
  } catch (err) {
    res.status(500).json({ error: "Failed to schedule reminder" });
  }
});

app.listen(5000, () => console.log("Server running on port 5000"));
