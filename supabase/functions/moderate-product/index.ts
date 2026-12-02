
import "@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "@supabase/server";

console.log("Hello from Functions!");

const moderateProductHandler = {
  fetch: withSupabase(
    { auth: ["publishable", "secret"] },
    async (req) => {
      const { name } = await req.json();

      return Response.json({
        message: `Hello ${name}!`,
      });
    },
  ),
};

export default moderateProductHandler;
