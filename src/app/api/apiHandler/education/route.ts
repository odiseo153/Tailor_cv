import { withAuth } from "@/lib/api-auth";
import { EducationHandler } from '@/app/Handler/PrismaHandler/EducationHandler';
import { NextResponse } from 'next/server';
import { isOwnImageUrl } from '@/lib/uploads';

const education_handler = new EducationHandler();

export const POST = withAuth(async (request: Request, _context: unknown, sessionUserId: string) => {
  try {
    const jsonData = await request.json();
    
    if (!jsonData || typeof jsonData !== 'object') {
      return NextResponse.json({ error: 'No se proporcionó un payload válido' }, { status: 400 });
    }
    
    jsonData.userId = sessionUserId;
    const { institution, degree, startDate, endDate, userId, image } = jsonData;
    
    if (!institution || !degree || !startDate  || !userId) {
      return NextResponse.json({ error: 'Faltan parametros' }, { status: 400 });
    }
    if (image && !isOwnImageUrl(image, userId)) {
      return NextResponse.json({ error: 'Imagen inválida' }, { status: 400 });
    }
    
    // Convertir las fechas a objetos Date
    const parsedStartDate = new Date(startDate);
    const parsedEndDate = endDate ? new Date(endDate) : null;
    
    const resultado = await education_handler.create({
      institution,
      degree,
      startDate: parsedStartDate,
      endDate: parsedEndDate,
      image: image || null,
      userId
    });

    if (!resultado.success) {
      return NextResponse.json(
        { error: typeof resultado.data === 'string' ? resultado.data : 'Education creation failed', resultado },
        { status: 400 }
      );
    }
    
    return NextResponse.json({ resultado });
    
  } catch (error: any) {
    console.error("Error processing request in /api/apiHandler/education:", error);
    return NextResponse.json(
      { error: 'Error al procesar la solicitud para crear un education: ' + (error.message || 'Error desconocido') },
      { status: 500 }
    );
  }
});
