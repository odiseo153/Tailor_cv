import { withAuth, notFound, ownsRecord } from "@/lib/api-auth";
import { NextResponse } from 'next/server';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export const PUT = withAuth(async (request: Request, { params }: { params: Promise<{ id: string }> }, sessionUserId: string) => {
  if (!(await ownsRecord("cvPreferences", (await params).id, sessionUserId))) return notFound();
  try {
    const { id } = await params;
    const data = await request.json();
    
    if (!id) {
      return NextResponse.json({ 
        success: false,
        error: 'ID de preferencia requerido'
      }, { status: 400 });
    }

    // Actualizar preferencia
    const updatedPreference = await prisma.cvPreferences.update({
      where: { id },
      data: {
        template: data.template,
        primaryColor: data.primaryColor,
        secondaryColor: data.secondaryColor,
        fontFamily: data.fontFamily,
        fontSize: data.fontSize,
        spacing: data.spacing,
        showPhoto: data.showPhoto,
        showContact: data.showContact,
        showSocial: data.showSocial,
        pageSize: data.pageSize
      }
    });

    return NextResponse.json({
      success: true,
      resultado: {
        message: "Preferencias de CV actualizadas correctamente",
        data: updatedPreference
      }
    });

  } catch (error: any) {
    console.error("Error actualizando preferencias de CV:", error);
    return NextResponse.json({ 
      success: false, 
      error: 'Error al actualizar preferencias: ' + (error.message || 'Error desconocido')
    }, { status: 500 });
  }
});

export const DELETE = withAuth(async (request: Request, { params }: { params: Promise<{ id: string }> }, sessionUserId: string) => {
  if (!(await ownsRecord("cvPreferences", (await params).id, sessionUserId))) return notFound();
  try {
    const { id } = await  params;
    
    if (!id) {
      return NextResponse.json({ 
        success: false,
        error: 'ID de preferencia requerido'
      }, { status: 400 });
    }

    // Eliminar preferencia
    await prisma.cvPreferences.delete({
      where: { id }
    });

    return NextResponse.json({
      success: true,
      resultado: {
        message: "Preferencias de CV eliminadas correctamente"
      }
    });

  } catch (error: any) {
    console.error("Error eliminando preferencias de CV:", error);
    return NextResponse.json({ 
      success: false, 
      error: 'Error al eliminar preferencias: ' + (error.message || 'Error desconocido')
    }, { status: 500 });
  }
}); 