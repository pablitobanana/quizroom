import { exportQuiz } from "@/lib/quiz/io";
import { handler, requireApiUser } from "@/server/http";
import { getQuiz } from "@/server/quizzes";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (req: Request, { params }: Ctx) => {
  const user = await requireApiUser(req);
  const quiz = await getQuiz(user.id, (await params).id);
  const body = JSON.stringify(exportQuiz({ title: quiz.title, description: quiz.description, questions: quiz.questions }), null, 2);
  const slug = quiz.title.normalize("NFD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 50) || "questionnaire";
  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slug}.quizroom.json"`,
    },
  });
});
