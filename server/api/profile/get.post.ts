export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("id, first_name, age, photo_url, gender, bio, cartoon_url, avatar_mode, interests")
    .eq("id", auth.userId)
    .maybeSingle();
  return (
    data ?? {
      id: auth.userId,
      first_name: null,
      age: null,
      photo_url: null,
      gender: null,
      bio: null,
      cartoon_url: null,
      interests: [] as string[],
      avatar_mode: "photo",
    }
  );
});
