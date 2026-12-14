import { withAuth } from "@/lib/api-auth";
import { SkillsHandler } from '@/app/Handler/PrismaHandler/SkillsHandler';
import { NextResponse } from 'next/server';

const skill_handler = new SkillsHandler();

export const POST = withAuth(async (request: Request, _context: unknown, sessionUserId: string) => {
  try {
    const jsonData = await request.json();

    jsonData.userId = sessionUserId;
    const { name, level, userId } = jsonData;


    if (!name || !level || !userId) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const objectData = {
      name: name as string,
      level: Number.parseInt(level as string, 10),
      userId: userId as string,
    };

    const resultado = await skill_handler.create(objectData);

    if (!resultado.success) {
      return NextResponse.json(
        { error: typeof resultado.data === 'string' ? resultado.data : 'Skill creation failed', resultado },
        { status: 400 }
      );
    }

    return NextResponse.json({ resultado });

  } catch (error: any) {
    console.error("Error processing request in /api/route:", error);
    return NextResponse.json({ error: 'Error al procesar la solicitud para iniciar sesion : ' + (error.message || 'Error desconocido') }, { status: 500 });
  }
});


