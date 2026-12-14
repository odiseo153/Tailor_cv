import { withAuth } from "@/lib/api-auth";
import { WorkExperienceHandler } from '@/app/Handler/PrismaHandler/WorkExperienceHandler';
import { NextResponse } from 'next/server';

const work_handler = new WorkExperienceHandler();

export const POST = withAuth(async (request: Request, _context: unknown, sessionUserId: string) => {
  try {
    const Data = await request.json();

    if (!Data || !Data.formData) {
      return NextResponse.json({ error: 'Invalid request body: Missing Data or formData' }, { status: 400 });
    }

    const jsonData = Data.formData;
    jsonData.userId = sessionUserId;

    let { company, jobTitle, startDate, endDate, description, userId } = jsonData;
    if (!company || !jobTitle || !startDate || !description || !userId) {
      return NextResponse.json({ error: 'Missing parameters', params: jsonData }, { status: 400 });
    }


    try {
      startDate = new Date(startDate);
      if (endDate) {
        endDate = new Date(endDate);
      }
    } catch (dateError) {
      return NextResponse.json({ error: 'Invalid date format' }, { status: 400 });
    }

    const resultado = await work_handler.create({
      company, jobTitle, startDate, endDate: endDate || null, description, userId
    });

    if (!resultado.success) {
      return NextResponse.json(
        { error: typeof resultado.data === 'string' ? resultado.data : 'Work creation failed', resultado },
        { status: 400 }
      );
    }

    return NextResponse.json({ resultado }, { status: 200 });

  } catch (error: any) {
    console.error("Error processing request in /api/apiWork/work:", error);
    return NextResponse.json({ error: 'Error processing request to save a work experience: ' + (error.message || 'Unknown error') }, { status: 500 });
  }
});
