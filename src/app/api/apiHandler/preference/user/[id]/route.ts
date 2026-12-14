import { withAuth, unauthorized } from "@/lib/api-auth";
import { NextResponse } from 'next/server';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export const GET = withAuth(async (request: Request, { params }: { params: Promise<{ id: string }> }, sessionUserId: string) => {
  if ((await params).id !== sessionUserId) return unauthorized();
  try { 
    const { id } = await params;
    
    if (!id) {
      return NextResponse.json({ 
        success: false,
        error: 'ID de usuario requerido'
      }, { status: 400 });
    }

    // Obtener las preferencias de CV del usuario
    const preference = await prisma.cvPreferences.findFirst({
      where: { userId: id }
    });

    return NextResponse.json({ 
      success: true,
      preference: preference
    });

  } catch (error: any) {
    console.error("Error obteniendo preferencias de CV del usuario:", error);
    return NextResponse.json({ 
      success: false, 
      error: 'Error al obtener preferencias: ' + (error.message || 'Error desconocido')
    }, { status: 500 });
  }
}); 