import { createBrowserRouter, Navigate } from 'react-router-dom';
import { Layout } from './components/Layout';
import { RequireAuth } from './components/RequireAuth';
import { LoginPage } from './features/auth/LoginPage';
import { InicioPage } from './features/inicio/InicioPage';
import { OperariosPage } from './features/operarios/OperariosPage';
import { ModelosPage } from './features/modelos/ModelosPage';
import { NuevoModeloPage } from './features/modelos/NuevoModeloPage';
import { VersionDetallePage } from './features/modelos/VersionDetallePage';
import { CatalogoPage } from './features/catalogo/CatalogoPage';
import { PlantillasPage } from './features/plantillas/PlantillasPage';
import { PlantillaDetallePage } from './features/plantillas/PlantillaDetallePage';
import { CortesPage } from './features/cortes/CortesPage';
import { NuevoCortePage } from './features/cortes/NuevoCortePage';
import { CorteDetallePage } from './features/cortes/CorteDetallePage';
import { AnticiposPage } from './features/anticipos/AnticiposPage';
import { AsistenciaPage } from './features/asistencia/AsistenciaPage';
import { CuadernoPage } from './features/cuaderno/CuadernoPage';
import { RendimientoPage } from './features/cuaderno/RendimientoPage';
import { ComprasPage, CostosFijosPage, CostosPage, InventarioPage } from './features/costos/CostosPage';
import { FichaCostoPage } from './features/costos/FichaCostoPage';
import { LiquidacionPage } from './features/liquidacion/LiquidacionPage';
import { RendicionPage } from './features/rendicion/RendicionPage';
import { ConfiguracionPage } from './features/configuracion/ConfiguracionPage';
import { TableroPage } from './features/dinero/TableroPage';
import { VentasPage } from './features/dinero/VentasPage';
import { CajaPage } from './features/dinero/CajaPage';
import { HojaGastosPage } from './features/dinero/HojaGastosPage';
import { CuadernoGastosPage } from './features/dinero/CuadernoGastosPage';
import { MiPlataPage } from './features/dinero/MiPlataPage';
import { GuiaPage } from './features/guia/GuiaPage';
import { ReportesPage } from './features/reportes/ReportesPage';
import { CuentasPorPagarPage } from './features/dinero/CuentasPorPagarPage';
import { CuentasPorCobrarPage } from './features/dinero/CuentasPorCobrarPage';
import { CatalogoProductosPage } from './features/costos/CatalogoProductosPage';
import { PantallaError } from './components/PantallaError';
import { RecepcionPage } from './features/recepcion/RecepcionPage';
import { UsuariosPage } from './features/usuarios/UsuariosPage';

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage />, errorElement: <PantallaError /> },
  {
    element: (
      <RequireAuth>
        <Layout />
      </RequireAuth>
    ),
    errorElement: <PantallaError />,
    children: [
      {
        // si falla una página, el error se muestra dentro del Layout (queda el menú)
        errorElement: <PantallaError />,
        children: [
          { path: '/', element: <InicioPage /> },
          { path: '/operarios', element: <OperariosPage /> },
          { path: '/modelos', element: <ModelosPage /> },
          { path: '/modelos/nuevo', element: <NuevoModeloPage /> },
          { path: '/modelos/versiones/:versionId', element: <VersionDetallePage /> },
          { path: '/plantillas', element: <PlantillasPage /> },
          { path: '/plantillas/:plantillaId', element: <PlantillaDetallePage /> },
          { path: '/catalogo', element: <CatalogoPage /> },
          { path: '/cortes', element: <CortesPage /> },
          { path: '/cortes/nuevo', element: <NuevoCortePage /> },
          { path: '/cortes/:corteId', element: <CorteDetallePage /> },
          { path: '/anticipos', element: <AnticiposPage /> },
          { path: '/cuaderno', element: <CuadernoPage /> },
          { path: '/cuaderno/rendimiento', element: <RendimientoPage /> },
          { path: '/asistencia', element: <AsistenciaPage /> },
          { path: '/liquidacion', element: <LiquidacionPage /> },
          { path: '/rendicion', element: <RendicionPage /> },
          { path: '/costos', element: <CostosPage /> },
          { path: '/compras', element: <ComprasPage /> },
          { path: '/inventario', element: <InventarioPage /> },
          { path: '/costos-fijos', element: <CostosFijosPage /> },
          { path: '/productos', element: <CatalogoProductosPage /> },
          { path: '/costos/fichas/:fichaId', element: <FichaCostoPage /> },
          { path: '/tablero', element: <TableroPage /> },
          { path: '/ventas', element: <VentasPage /> },
          { path: '/caja', element: <CajaPage /> },
          { path: '/caja/semana', element: <HojaGastosPage /> },
          { path: '/caja/diario', element: <CuadernoGastosPage /> },
          { path: '/mi-plata', element: <MiPlataPage /> },
          { path: '/guia', element: <GuiaPage /> },
          { path: '/reportes', element: <ReportesPage /> },
          { path: '/cuentas-por-pagar', element: <CuentasPorPagarPage /> },
          { path: '/cuentas-por-cobrar', element: <CuentasPorCobrarPage /> },
          { path: '/configuracion', element: <ConfiguracionPage /> },
          { path: '/recepcion', element: <RecepcionPage /> },
          { path: '/usuarios', element: <UsuariosPage /> },
          { path: '*', element: <Navigate to="/" replace /> },
        ],
      },
    ],
  },
]);
