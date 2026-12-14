import { withAuth, notFound, ownsRecord, unauthorized } from "@/lib/api-auth";
import { WorkExperienceHandler } from '@/app/Handler/PrismaHandler/WorkExperienceHandler';
import { NextResponse,NextRequest } from 'next/server';

const work_handler = new WorkExperienceHandler();

export const PUT = withAuth(async (request: NextRequest, { params }: { params: Promise<{ id: string }> }, sessionUserId: string) => {
  if (!(await ownsRecord("workExperience", (await params).id, sessionUserId))) return notFound();
  try {
    const { id } = await params;
    const data = await request.json();
    const jsonData = data.formData;
    jsonData.userId = sessionUserId;

    const {company,jobTitle,startDate,endDate,description } = jsonData;
    
    if (!company || !jobTitle || !startDate || !description) {
      return NextResponse.json({ error: 'Faltan parametros',jsonData }, { status: 400 });
    }
    
    const resultado = await work_handler.update(id,jsonData);

    if (!resultado.success) {
      return NextResponse.json(
        { error: typeof resultado.data === 'string' ? resultado.data : 'Work update failed', resultado },
        { status: 400 }
      );
    }

    return NextResponse.json({ resultado });

  } catch (error: any) {
    console.error("Error processing request in /api/route:", error);
    return NextResponse.json({ error: 'Error al procesar la solicitud para actualizar work : ' + (error.message || 'Error desconocido') }, { status: 500 });
  }
});


export const DELETE = withAuth(async (request: NextRequest, { params }: { params: Promise<{ id: string }>}, sessionUserId: string) => {
  if (!(await ownsRecord("workExperience", (await params).id, sessionUserId))) return notFound();
  try {
    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: 'Missing work experience ID' }, { status: 400 });
    }

    const resultado = await work_handler.delete(id);

    if (!resultado.success) {
      return NextResponse.json(
        { error: typeof resultado.data === 'string' ? resultado.data : 'Work delete failed', resultado },
        { status: 400 }
      );
    }

    return NextResponse.json({ resultado });
  } catch (error: any) {
    console.error("Error processing request in /api/route:", error);
    return NextResponse.json({ error: 'Error al procesar la solicitud para delete para work experience : ' + (error.message || 'Error desconocido') }, { status: 500 });
  }
});


  export const GET = withAuth(async (request: NextRequest, { params }: { params: Promise<{ id: string }>  }, sessionUserId: string) => {
  if ((await params).id !== sessionUserId) return unauthorized();
    try {
      const { id } = await params;
      if (!id) {
        return NextResponse.json({ error: 'Missing User ID' }, { status: 400 });
      }
  
      const resultado = await work_handler.get(id);

      if (!resultado.success) {
        return NextResponse.json(
          { error: typeof resultado.data === 'string' ? resultado.data : 'Work fetch failed', resultado },
          { status: 400 }
        );
      }
  
      return NextResponse.json({ resultado });
    } catch (error: any) {
      console.error("Error processing request in /api/route:", error);
      return NextResponse.json({ error: 'Error al procesar la solicitud para delete para work experience : ' + (error.message || 'Error desconocido') }, { status: 500 });
    }
});

