import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";

dotenv.config();

//saltRounds is the number of rounds of hashing to apply to the password. The higher the number, the more secure the hash will be, but it will also take longer to compute. 12 is a good balance between security and performance.
const saltRounds = 12;

//converts plain password into hashed password using bcryptjs
export async function hashPassword(plainPassword) {
  return bcrypt.hash(plainPassword, saltRounds);
}

//returns true if the plain password matches the hash password else false
//does not actually convert the plain password into hash but compares the plain password with the hash password using bcrypt js
export async function verifyPassword(plainPassword, passwordHash) {
  return bcrypt.compare(plainPassword, passwordHash);
}

//generates a jwt token using user id and email as payload, JWT_SECRET as the secret key and expireIn as option with value of 7 days
//general form for jwt.sign -> (payload,secret,options)
export function generateToken(user) {
  return jwt.sign({ sub: user.id, email: user.email }, process.env.JWT_SECRET, {
    expiresIn: "7d",
  });
}
