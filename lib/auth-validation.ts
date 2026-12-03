export function validateAuthCredentials(email: string, password: string) {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !/^\S+@\S+\.\S+$/.test(normalizedEmail)) return "Enter valid email.";
  if (password.length < 8) return "Password must contain at least 8 characters.";
  return null;
}