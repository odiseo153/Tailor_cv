import { withAuth, unauthorized } from "@/lib/api-auth";
import { UserHandler } from '@/app/Handler/PrismaHandler/UserHandler';
import { NextResponse } from 'next/server';

const user_handler = new UserHandler();

export const PUT = withAuth(async (request: Request, _context: unknown, sessionUserId: string) => {
  try {
    const jsonData = await request.json();

    const {id,name,email,phone,password,location,profilePicture} = jsonData;

    if (id !== sessionUserId) return unauthorized();
    if (!id) {
      return NextResponse.json({ error: 'El parametro "id" es requerido' }, { status: 400 });
    }
    

    const resultado = await user_handler.update(id,jsonData);

    return NextResponse.json({ resultado });

  } catch (error: any) {
    console.error("Error processing request in /api/route:", error);
    return NextResponse.json({ error: 'Error al procesar : ' + (error.message || 'Error desconocido') }, { status: 500 });
  }
});
