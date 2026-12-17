import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getToken } from 'next-auth/jwt';

// Rutas públicas (sin necesidad de autenticación)
const publicRoutes = [
  '/',
  '/auth/login',
  '/auth/register',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/verify-email',
  '/auth/error',
  // Cualquiera puede probarlas; las acciones que requieren cuenta se bloquean dentro.
  '/generar-cv',
  '/buscar-trabajo',
  '/_next',
  '/images',
];

// API sin sesión: NextAuth (incluye /api/auth/register) y login. El resto de /api exige sesión (401 en JSON).
const publicApiRoutes = [
  '/api/auth',
  '/api/apiHandler/login',
];

// API que también usan invitados en /generar-cv y /buscar-trabajo: la ruta limita a los invitados por IP.
const guestApiRoutes = ['/api/ai', '/api/ai-models', '/api/cv-file', '/api/job-search'];
// Solo lectura sin sesión (las escrituras de estas rutas exigen sesión en la propia ruta).
const guestReadApiRoutes = ['/api/templates'];

// Rutas accesibles solo para usuarios no autenticados
const authRoutes = [
  '/auth/login',
  '/auth/register',
  '/auth/forgot-password',
];

async function hasSession(request: NextRequest): Promise<boolean> {
  const token = await getToken({
    req: request,
    secret: process.env.NEXTAUTH_SECRET,
    secureCookie: process.env.NODE_ENV === 'production',
    cookieName: "next-auth.session-token",
  });
  return Boolean(token);
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith('/api/')) {
    if (publicApiRoutes.some(route => pathname.startsWith(route))) return NextResponse.next();
    if (guestApiRoutes.includes(pathname)) return NextResponse.next();
    if (request.method === 'GET' && guestReadApiRoutes.includes(pathname)) return NextResponse.next();
    try {
      if (await hasSession(request)) return NextResponse.next();
    } catch (error) {
      console.error('Error verificando sesión:', error);
    }
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }


  // Verificar si es una ruta pública o de recursos estáticos sin necesidad de verificar token
  const isStaticAsset = pathname.includes('/_next') ||
    pathname.includes('/images') ||
    pathname.includes('/locales') ||
    pathname.endsWith('.ico') ||
    pathname.endsWith('.png') ||
    pathname.endsWith('.jpg') ||
    pathname.endsWith('.json') ||
    pathname.includes('/api/auth');

  const isPublicRoute = publicRoutes.some(route =>
    route === '/' ? pathname === route : pathname.startsWith(route)
  );

  if (isStaticAsset || isPublicRoute) {
    return NextResponse.next();
  }


  // 🔐 Obtener token del usuario autenticado con opciones optimizadas
  try {
    const token = await hasSession(request);

    const isAuthRoute = authRoutes.some(route =>
      pathname === route || pathname.startsWith(route)
    );

    const response = NextResponse.next();

    // 🔐 Redirigir al home si el usuario NO tiene sesión y la ruta NO es pública
    if (!token) {
      return NextResponse.redirect(new URL('/', request.url));
    }

    // 🔁 Redirigir si el usuario YA está autenticado e intenta acceder a login/register
    if (token && isAuthRoute) {
      return NextResponse.redirect(new URL('/profile', request.url));
    }

    // 🛡️ Encabezados de seguridad
    const securityHeaders = {
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'X-XSS-Protection': '1; mode=block',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      'Content-Security-Policy': `
        default-src 'self';
        script-src 'self' 'unsafe-inline' 'unsafe-eval';
        style-src 'self' 'unsafe-inline';
        img-src 'self' blob: data:;
        font-src 'self';
        connect-src 'self';
        frame-src 'self';
      `.replace(/\s+/g, ' ').trim(),
    };

    Object.entries(securityHeaders).forEach(([key, value]) => {
      response.headers.set(key, value);
    });

    return response;
  } catch (error) {
    console.error('Error verificando sesión:', error);
    // Si no se puede verificar la sesión, no se deja pasar.
    return NextResponse.redirect(new URL('/', request.url));
  }
}

// 🧩 Define qué rutas aplica este middleware - OPTIMIZADO
export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|images|.*\\.png$).*)',
  ],
};
