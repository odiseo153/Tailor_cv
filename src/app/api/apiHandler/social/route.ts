import { withAuth } from "@/lib/api-auth";
import { SocialLinksHandler } from '@/app/Handler/PrismaHandler/SocialLinksHandler';
import { NextRequest, NextResponse } from 'next/server';

const social_handler = new SocialLinksHandler();

export const POST = withAuth(async (request: NextRequest, _context: unknown, sessionUserId: string) => {
  try {
    const data = await request.json();
    const jsonData = data;
    
    jsonData.userId = sessionUserId;
    const { platform, url, userId } = jsonData;

    
    if (!platform || !url || !userId) {
      return NextResponse.json({ error: 'Faltan parametros',params:jsonData }, { status: 400 });
    }

    const resultado = await social_handler.create(jsonData);

    if (!resultado.success) {
      return NextResponse.json(
        { error: typeof resultado.data === 'string' ? resultado.data : 'Social link creation failed', resultado },
        { status: 400 }
      );
    }

    return NextResponse.json({ resultado });

  } catch (error: any) {
    console.error("Error processing request in /api/route:", error);
    return NextResponse.json({ error: 'Error al procesar la solicitud para iniciar sesion : ' + (error.message || 'Error desconocido') }, { status: 500 });
  }
});
