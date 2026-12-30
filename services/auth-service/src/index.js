import {monitor} from "../../shared/monitor.mjs";
import express from "express";
import dotenv from "dotenv";
import { z } from "zod";
import prisma from "./db.js";
import { hashPassword, verifyPassword, generateToken } from "./auth.js";
import { requireAuth } from "./requireAuth.js";

dotenv.config();

const app = express();
monitor(app,"auth-service");
const PORT = process.env.PORT || 4001;

app.use(express.json());

//handles async errors in express routes, so we don't have to use try/catch in every route
function asyncHandler(fn) {
  return (req, res, next) => fn(req, res, next).catch(next);
}

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "auth-service" });
});

//validation schema for signup request
const signupSchema = z.object({
  email: z.string().max(254).email(),
  password: z.string().max(128).min(8, "Password must be at least 8 characters"),
  name: z.string().trim().max(100).optional(),
});

//req -> express json parser -> zod validation -> check existing email -> bcrypt hash password -> prisma create user -> generate jwt -> return token and user
app.post(
  "/signup",
  asyncHandler(async (req, res) => {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const { email, password, name } = parsed.data;

    const existing = await prisma.user.findUnique({ where: { email } });

    if (existing) {
      return res
        .status(409)
        .json({ error: "An account with that email already exists" });
    }

    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({
      data: { email, passwordHash, name },
    });

    const token = generateToken(user);
    res
      .status(201)
      .json({
        token,
        user: { id: user.id, email: user.email, name: user.name },
      });
  }),
);

//validation schema for login request
const loginSchema = z.object({
  email: z.string().max(254).email(),
  password: z.string().min(1),
});

//helps ensure the password checking path still performs a bcrypt comparison when no user exists
const DUMMY_HASH =
  "$2b$12$Q7j2CCxapL7bXp3t3fTy4OdouIaVAL9WNxkEAkcuXBSx14rZSQmz2";

//login req -> validate input -> find user by email -> bcrypt.compare() -> valid password? -> if yes then generate jwt and send token else 401 error
app.post(
  "/login",
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "email and password are required" });
    }

    const { email, password } = parsed.data;

    const user = await prisma.user.findUnique({ where: { email } });
    const validPassword = await verifyPassword(
      password,
      user ? user.passwordHash : DUMMY_HASH,
    );

    if (!user || !validPassword) {
      return res.status(401).json({ error: "invalid email or password" });
    }

    const token = generateToken(user);

    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
      },
    });
  }),
);

//get request with token authorization -> requireAuth(midddleware) -> extract bearer token -> jwt.verify() -> create req.user -> next() -> find user using req.user.id -> send user data
app.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });

    if (!user) {
      return res.status(404).json({ error: "user not found" });
    }

    res.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        createdAt: user.createdAt,
      },
    });
  }),
);

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "something went wrong!" });
});

app.listen(PORT, process.env.INTERNAL_HOST, () => {
  console.log("auth-service listening on port " + PORT);
});
