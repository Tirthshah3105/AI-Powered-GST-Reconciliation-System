import type { SupabaseClient } from "@supabase/supabase-js";

export type UserProfileInput = {
  id: string;
  email: string;
  fullName: string;
  companyName: string;
  gstin: string;
};

export type UserProfileRecord = {
  full_name: string | null;
  company_name: string | null;
  gstin: string | null;
};

function isMissingTableError(message: string) {
  return (
    message.includes("Could not find the table") ||
    message.includes("relation") && message.includes("does not exist")
  );
}

export async function findProfileByGstin(admin: SupabaseClient, gstin: string) {
  const profileResult = await admin
    .from("profiles")
    .select("id")
    .eq("gstin", gstin)
    .maybeSingle();

  if (!profileResult.error) {
    return profileResult.data;
  }

  if (!isMissingTableError(profileResult.error.message)) {
    throw new Error(profileResult.error.message);
  }

  const userResult = await admin
    .from("users")
    .select("id")
    .eq("gstin", gstin)
    .maybeSingle();

  if (userResult.error) {
    throw new Error(userResult.error.message);
  }

  return userResult.data;
}

export async function insertUserProfile(admin: SupabaseClient, profile: UserProfileInput) {
  const profileInsert = await admin.from("profiles").insert({
    id: profile.id,
    full_name: profile.fullName,
    company_name: profile.companyName,
    gstin: profile.gstin,
    email: profile.email,
  });

  if (!profileInsert.error) {
    return;
  }

  if (!isMissingTableError(profileInsert.error.message)) {
    throw new Error(profileInsert.error.message);
  }

  const userInsert = await admin.from("users").insert({
    id: profile.id,
    email: profile.email,
    name: profile.fullName,
    company_name: profile.companyName,
    gstin: profile.gstin,
  });

  if (userInsert.error) {
    throw new Error(userInsert.error.message);
  }
}

export async function getUserProfile(admin: SupabaseClient, userId: string) {
  const profileResult = await admin
    .from("profiles")
    .select("full_name,company_name,gstin")
    .eq("id", userId)
    .maybeSingle();

  if (!profileResult.error) {
    return profileResult.data satisfies UserProfileRecord | null;
  }

  if (!isMissingTableError(profileResult.error.message)) {
    throw new Error(profileResult.error.message);
  }

  const userResult = await admin
    .from("users")
    .select("name,company_name,gstin")
    .eq("id", userId)
    .maybeSingle();

  if (userResult.error) {
    throw new Error(userResult.error.message);
  }

  if (!userResult.data) {
    return null;
  }

  return {
    full_name: userResult.data.name,
    company_name: userResult.data.company_name,
    gstin: userResult.data.gstin,
  } satisfies UserProfileRecord;
}
