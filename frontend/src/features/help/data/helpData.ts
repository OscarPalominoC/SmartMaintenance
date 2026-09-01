export interface FAQItem {
  id: number;
  question_es: string;
  question_en: string;
  answer_es: string;
  answer_en: string;
  category_id: string;
  tags: string[];
}

export interface HelpArticle {
  id: string;
  title_es: string;
  title_en: string;
  summary_es: string;
  summary_en: string;
  content_es: string[];
  content_en: string[];
  badge?: string;
  relatedFaqIds?: number[];
}

export interface HelpCategory {
  id: string;
  icon: string;
  title_es: string;
  title_en: string;
  description_es: string;
  description_en: string;
  articles: HelpArticle[];
}

export interface ContextualHelpMapping {
  routePattern: string;
  topic_es: string;
  topic_en: string;
  description_es: string;
  description_en: string;
  primaryArticleId: string;
  primaryCategoryId: string;
  quickTips_es: string[];
  quickTips_en: string[];
  suggestedFaqIds: number[];
}

export const faqsData: FAQItem[] = [
  {
    id: 1,
    question_es: '¿Qué es SmartMaintenance Lite?',
    question_en: 'What is SmartMaintenance Lite?',
    answer_es: 'SmartMaintenance Lite es una plataforma web para gestionar equipos, mantenimientos preventivos, órdenes de trabajo, incidencias, evidencias, alertas y reportes de mantenimiento en empresas.',
    answer_en: 'SmartMaintenance Lite is a web platform designed to manage industrial equipment, preventive maintenance, work orders, incidents, photographic evidence, alerts, and maintenance reports in organizations.',
    category_id: 'getting-started',
    tags: ['general', 'overview', 'plataforma', 'smartmaintenance']
  },
  {
    id: 2,
    question_es: '¿Qué puedo hacer en SmartMaintenance Lite?',
    question_en: 'What can I do in SmartMaintenance Lite?',
    answer_es: 'Dependiendo de los permisos asignados a tu usuario puedes:\n- Consultar y registrar equipos.\n- Programar mantenimientos y calendarios.\n- Crear y gestionar órdenes de trabajo.\n- Asignar técnicos y registrar mantenimientos ejecutados.\n- Reportar fallas e incidencias.\n- Adjuntar fotografías y evidencias.\n- Aprobar mantenimientos con firma digital.\n- Consultar historial y trazabilidad.\n- Generar reportes avanzados con gráficos exportables a PDF/Excel.\n- Consultar indicadores (KPIs).\n- Gestionar personal, roles y permisos.\n\n*Nota: No todos los usuarios tienen acceso a todas estas funciones según su rol.*',
    answer_en: 'Depending on your assigned permissions, you can:\n- Search and register industrial equipment.\n- Schedule maintenance in the calendar.\n- Create and manage work orders.\n- Assign technicians and track executed tasks.\n- Report failures and incidents.\n- Attach photos and compressed evidence.\n- Approve work orders with digital signatures.\n- Inspect historical audits and traceability.\n- Generate advanced reports and analytics exportable to PDF/Excel.\n- Monitor KPIs and uptime.\n- Manage staff, roles, and granular permissions.\n\n*Note: User access depends on assigned RBAC permissions.*',
    category_id: 'getting-started',
    tags: ['funcionalidades', 'capacidades', 'features']
  },
  {
    id: 3,
    question_es: '¿Qué son los roles?',
    question_en: 'What are roles?',
    answer_es: 'Los roles determinan el nivel de acceso que tiene un usuario dentro de la empresa.\nSmartMaintenance Lite permite utilizar roles como:\n- Propietario (Owner)\n- Administrador\n- Jefe de Taller\n- Supervisor\n- Técnico / Operario de Mantenimiento\n- Cliente Externo / Auditor\n\nTambién pueden existir roles personalizados creados por el Propietario.',
    answer_en: 'Roles determine the access level and permissions a user has within the company.\nSmartMaintenance Lite supports roles such as:\n- Owner (Propietario)\n- Administrator\n- Workshop Manager / Jefe de Taller\n- Supervisor\n- Maintenance Technician / Operator\n- External Client / Auditor\n\nCustom roles can also be created by the Company Owner.',
    category_id: 'roles-permissions',
    tags: ['roles', 'seguridad', 'rbac', 'permisos']
  },
  {
    id: 4,
    question_es: '¿Quién puede crear roles?',
    question_en: 'Who can create roles?',
    answer_es: 'Únicamente el propietario de la empresa. El propietario puede crear roles personalizados y definir qué acciones puede realizar cada rol (lectura, escritura, eliminación, aprobación). Por ejemplo, puede crear "Coordinador de Mantenimiento" con acceso para consultar y editar órdenes de trabajo, pero sin acceso a usuarios o configuración de roles.',
    answer_en: 'Only the company Owner. The Owner can create custom roles and define specific granular actions (read, write, delete, approve). For instance, an Owner can create "Maintenance Coordinator" with access to view and edit work orders, but without access to user management or role configurations.',
    category_id: 'roles-permissions',
    tags: ['propietario', 'crear roles', 'roles', 'seguridad']
  },
  {
    id: 5,
    question_es: '¿Puedo cambiar los permisos de un usuario?',
    question_en: 'Can I change a user\'s permissions?',
    answer_es: 'Los permisos se administran mediante los roles. En lugar de asignar permisos individualmente a cada usuario, el propietario configura un rol en la matriz de permisos y posteriormente asigna ese rol al usuario.',
    answer_en: 'Permissions are managed through roles. Instead of configuring individual permissions per user, the Owner defines a role in the permission matrix and assigns that role to the user.',
    category_id: 'roles-permissions',
    tags: ['usuarios', 'permisos', 'asignacion']
  },
  {
    id: 6,
    question_es: '¿Puede un administrador crear roles?',
    question_en: 'Can an administrator create roles?',
    answer_es: 'No. El administrador puede tener amplios permisos operativos, pero la administración de roles y permisos es una función exclusiva del propietario para garantizar la máxima seguridad y gobernanza.',
    answer_en: 'No. While administrators may have extensive operational permissions, managing roles and authorization matrices is strictly restricted to the Company Owner to ensure corporate governance and security.',
    category_id: 'roles-permissions',
    tags: ['administrador', 'propietario', 'restricciones']
  },
  {
    id: 7,
    question_es: '¿Qué es una orden de trabajo?',
    question_en: 'What is a work order?',
    answer_es: 'Una orden de trabajo representa una actividad de mantenimiento que debe realizarse sobre un equipo.\nPuede contener:\n- Equipo asignado.\n- Tipo de mantenimiento (Preventivo / Correctivo / Predictivo).\n- Prioridad (Baja, Media, Alta, Crítica).\n- Descripción y observaciones.\n- Técnico responsable.\n- Fecha programada y límite.\n- Lista de actividades y checklist.\n- Fotografías y evidencias.\n- Estado del flujo.\n- Aprobación y firmas digitales.',
    answer_en: 'A work order represents a maintenance task that must be performed on an equipment item.\nIt includes:\n- Assigned equipment.\n- Maintenance type (Preventive / Corrective / Predictive).\n- Priority (Low, Medium, High, Critical).\n- Description and notes.\n- Assigned technician.\n- Scheduled & due dates.\n- Checklist activities.\n- Photos and technical evidence.\n- Workflow status.\n- Digital approvals and signatures.',
    category_id: 'work-orders',
    tags: ['orden de trabajo', 'ot', 'mantenimiento', 'checklist']
  },
  {
    id: 8,
    question_es: '¿Qué estados puede tener una orden?',
    question_en: 'What statuses can a work order have?',
    answer_es: 'Dependiendo del flujo configurado:\nPendiente → Asignada → En ejecución → En revisión → Completada.\nTambién pueden existir estados especiales como: Atrasada o Cancelada.',
    answer_en: 'Depending on the configured lifecycle:\nPending → Assigned → In Progress → In Review → Completed.\nSpecial statuses also include: Overdue and Cancelled.',
    category_id: 'work-orders',
    tags: ['estados', 'flujo', 'ciclo de vida', 'status']
  },
  {
    id: 9,
    question_es: '¿Quién puede editar una orden de trabajo?',
    question_en: 'Who can edit a work order?',
    answer_es: 'Depende de los permisos asignados al usuario. Un usuario necesita permiso de escritura sobre el módulo de órdenes de trabajo para modificarla. Tener permiso para consultar una orden no significa automáticamente tener permiso para editarla.',
    answer_en: 'It depends on the user\'s assigned permissions. A user requires write permissions on the Work Orders module to edit it. Having read-only access does not automatically grant editing privileges.',
    category_id: 'work-orders',
    tags: ['editar', 'permisos', 'seguridad']
  },
  {
    id: 10,
    question_es: '¿Qué puede hacer un técnico?',
    question_en: 'What can a technician do?',
    answer_es: 'Según sus permisos asignados, un técnico puede:\n- Consultar las órdenes asignadas a su nombre.\n- Iniciar el mantenimiento y marcar tiempos.\n- Registrar actividades del checklist.\n- Registrar observaciones y notas técnicas.\n- Adjuntar evidencias fotográficas desde su cámara/móvil.\n- Finalizar trabajos y solicitar revisión.\n- Reportar anomalías e incidencias encontradas.\n\nEl técnico no obtiene automáticamente permisos administrativos por pertenecer al sistema.',
    answer_en: 'According to assigned permissions, a technician can:\n- View assigned work orders.\n- Start maintenance execution.\n- Complete checklist items.\n- Add operational notes and observations.\n- Capture and attach photos from mobile or desktop.\n- Finish tasks and request approval.\n- Report anomalies and new incidents.\n\nTechnicians do not automatically receive administrative privileges.',
    category_id: 'maintenance',
    tags: ['tecnico', 'operario', 'ejecucion', 'campo']
  },
  {
    id: 11,
    question_es: '¿Puedo tomar fotografías desde el celular?',
    question_en: 'Can I take photos directly from my mobile phone?',
    answer_es: 'Sí. Cuando una actividad u orden permita adjuntar evidencias, puedes utilizar la cámara de tu dispositivo móvil para tomar fotografías en tiempo real o seleccionar imágenes existentes de tu galería. Las fotografías se procesan y optimizan automáticamente en el cliente antes de subirse para reducir su tamaño y acelerar la carga.',
    answer_en: 'Yes. Whenever a work order or checklist activity allows attaching evidence, you can use your mobile camera directly or select images from your gallery. Photos are automatically compressed in-browser before uploading to minimize payload size and boost performance.',
    category_id: 'evidences',
    tags: ['fotografias', 'camara', 'movil', 'evidencias']
  },
  {
    id: 12,
    question_es: '¿Las fotografías pierden calidad?',
    question_en: 'Do photos lose quality during compression?',
    answer_es: 'Las imágenes se optimizan de forma inteligente para conservar una calidad nítida y suficiente para la documentación técnica industrial mientras se reduce su tamaño significativamente. El objetivo es lograr un equilibrio perfecto entre calidad de evidencia + velocidad de carga + ahorro de almacenamiento.',
    answer_en: 'Images undergo smart client-side optimization to preserve sharp visual clarity required for industrial documentation while reducing file size drastically. This guarantees optimal balance between evidence quality, upload speed, and storage economy.',
    category_id: 'evidences',
    tags: ['calidad', 'compresion', 'imagenes']
  },
  {
    id: 13,
    question_es: '¿Qué puedo hacer si una máquina presenta una falla?',
    question_en: 'What should I do if a machine malfunctions?',
    answer_es: 'Si tienes permisos para reportar incidencias, puedes ir al módulo de Incidencias y crear un reporte indicando:\n- Máquina afectada.\n- Descripción detallada del problema.\n- Nivel de severidad (Baja, Media, Alta, Crítica).\n- Fotografía de la falla.\n- Información adicional.\nLa incidencia podrá posteriormente ser convertida en una Orden de Trabajo por el supervisor.',
    answer_en: 'If you have permission to report incidents, navigate to Incidents and file a ticket specifying:\n- Affected equipment.\n- Problem description.\n- Severity level (Low, Medium, High, Critical).\n- Photo of the failure.\n- Additional diagnostic info.\nThe incident can subsequently be triaged and converted into a Work Order by supervisors.',
    category_id: 'incidents',
    tags: ['falla', 'incidencia', 'averia', 'reporte']
  },
  {
    id: 14,
    question_es: '¿Puedo consultar el historial de una máquina?',
    question_en: 'Can I view a machine\'s historical records?',
    answer_es: 'Sí, siempre que tu usuario tenga permiso para consultar el equipo. El historial incluye:\n- Mantenimientos preventivos y correctivos ejecutados.\n- Intervenciones y piezas reemplazadas.\n- Observaciones técnicas.\n- Incidencias reportadas.\n- Técnicos responsables.\n- Fechas y estados.\n- Evidencias fotográficas y firmas de aprobación.',
    answer_en: 'Yes, provided your account has permission to view equipment. The history includes:\n- Completed preventive and corrective maintenance.\n- Interventions and component replacements.\n- Technical notes.\n- Historical incident logs.\n- Assigned technicians.\n- Timelines and statuses.\n- Photographic evidence and approval signatures.',
    category_id: 'equipment',
    tags: ['historial', 'trazabilidad', 'hoja de vida', 'maquinas']
  },
  {
    id: 15,
    question_es: '¿Quién puede aprobar un mantenimiento?',
    question_en: 'Who can approve a maintenance order?',
    answer_es: 'La aprobación depende del flujo y de los permisos configurados en la empresa. Normalmente corresponde a roles como Supervisor o Jefe de Taller. El usuario debe contar con el permiso explícito de "Aprobación" en el módulo de Órdenes de Trabajo.',
    answer_en: 'Approval depends on the workflow and company role configuration. Usually it is assigned to Supervisors or Workshop Managers who have explicit "Approve" permissions in the Work Orders module.',
    category_id: 'maintenance',
    tags: ['aprobacion', 'supervisor', 'jefe de taller', 'firma']
  },
  {
    id: 16,
    question_es: '¿Las aprobaciones tienen firma?',
    question_en: 'Do approvals include digital signatures?',
    answer_es: 'Sí. Cuando el flujo de aprobación utiliza firma digital, la firma manuscrita o digitalizada del usuario se incorpora como evidencia de auditoría inmutable. El sistema conserva: Quién aprobó, Qué aprobó, Cuándo lo aprobó (timestamp UTC) y La firma correspondiente.',
    answer_en: 'Yes. When digital signature workflows are enabled, the supervisor\'s signature is permanently embedded into the audit log. The system records: Approver identity, Target work order, Exact timestamp, and the vector signature image.',
    category_id: 'audit',
    tags: ['firma digital', 'aprobacion', 'seguridad', 'validez']
  },
  {
    id: 17,
    question_es: '¿Qué información contienen los reportes?',
    question_en: 'What information do reports contain?',
    answer_es: 'Un reporte de mantenimiento puede incluir:\n- Resumen de equipos seleccionados y estado actual.\n- Lista de mantenimientos y órdenes ejecutadas.\n- Técnicos responsables y horas de trabajo.\n- Aprobaciones y firmas digitales.\n- Evidencias fotográficas adjuntas.\n- Historial de incidencias e intervenciones.\n- Indicadores clave (MTTR, MTBF, Cumplimiento preventivo).\n- Gráficos de tendencias y trazabilidad.',
    answer_en: 'A maintenance report can include:\n- Selected equipment summary and status.\n- Executed work orders and maintenance logs.\n- Assigned technicians and labor hours.\n- Digital approvals and signatures.\n- Attached photographic evidence.\n- Incident and intervention logs.\n- Key Performance Indicators (MTTR, MTBF, Preventive Compliance).\n- Trend analytics charts and audit traceability.',
    category_id: 'reports',
    tags: ['reportes', 'pdf', 'excel', 'kpi', 'graficos']
  },
  {
    id: 18,
    question_es: '¿Puedo decidir qué máquinas aparecen en un reporte?',
    question_en: 'Can I choose which machines appear in a report?',
    answer_es: 'Sí. Al generar un reporte puedes seleccionar individualmente los equipos o filtrar por categorías/áreas y establecer el período deseado. Esto permite generar reportes específicos como "Compresores de Planta A — agosto de 2026".',
    answer_en: 'Yes. When generating a report you can individually pick machines or filter by category/area and specify exact date ranges. This allows tailored reports like "Plant A Air Compressors — August 2026".',
    category_id: 'reports',
    tags: ['seleccion', 'filtros', 'maquinas', 'personalizado']
  },
  {
    id: 19,
    question_es: '¿Qué muestran los gráficos de los reportes?',
    question_en: 'What do report charts display?',
    answer_es: 'Los gráficos permiten analizar tendencias clave como:\n- Mantenimientos a lo largo del tiempo (evolución mensual/semanal).\n- Distribución por tipo (Preventivo vs Correctivo).\n- Estado operativo de los equipos.\n- Incidencias más frecuentes por equipo.\n- Intervenciones por máquina.\n- Porcentaje de cumplimiento del plan preventivo.',
    answer_en: 'Report charts illustrate key business insights such as:\n- Maintenance volume over time (weekly/monthly trends).\n- Distribution by type (Preventive vs Corrective).\n- Equipment operational health.\n- Incident frequency by machine.\n- Interventions per equipment.\n- Preventive maintenance compliance percentage.',
    category_id: 'reports',
    tags: ['graficos', 'analitica', 'tendencias', 'dashboard']
  },
  {
    id: 20,
    question_es: '¿Qué es la trazabilidad?',
    question_en: 'What is traceability?',
    answer_es: 'La trazabilidad permite conocer de forma transparente y cronológica todo lo que ocurrió en el proceso de mantenimiento. Por ejemplo: Técnico ejecutó mantenimiento → registró actividades → adjuntó evidencia → Supervisor revisó → Supervisor aprobó con firma. Resulta indispensable para auditorías de calidad (ISO 9001 / IATF).',
    answer_en: 'Traceability provides a transparent and immutable chronological log of every step in the maintenance lifecycle: Technician executed task → checked items → uploaded photos → Supervisor reviewed → Supervisor approved with signature. Essential for ISO 9001 and industrial compliance audits.',
    category_id: 'audit',
    tags: ['trazabilidad', 'auditoria', 'iso', 'cumplimiento']
  },
  {
    id: 21,
    question_es: '¿Puede un usuario de otra empresa ver mis equipos?',
    question_en: 'Can a user from another company see my equipment?',
    answer_es: 'No. SmartMaintenance Lite implementa estricto aislamiento multi-inquilino (Multi-tenant) por empresa a nivel de base de datos y API. Los usuarios únicamente pueden acceder a la información de su propia empresa y a los recursos autorizados por sus roles.',
    answer_en: 'No. SmartMaintenance Lite enforces strict multi-tenant isolation at both database and API layers. Users can only access data belonging to their own company and authorized by their RBAC roles.',
    category_id: 'getting-started',
    tags: ['seguridad', 'aislamiento', 'multiempresa', 'privacidad']
  },
  {
    id: 22,
    question_es: '¿Qué ocurre si intento acceder a una función que no tengo permitida?',
    question_en: 'What happens if I try to access an unauthorized function?',
    answer_es: 'El sistema impedirá el acceso y mostrará una pantalla de Acceso Denegado (Error 403 Forbidden) indicando claramente que no cuentas con la autorización requerida para esa acción.',
    answer_en: 'The system blocks the request and displays a 403 Forbidden screen informing you that your user role does not have authorization for that specific action.',
    category_id: 'roles-permissions',
    tags: ['403', 'prohibido', 'permisos', 'seguridad']
  },
  {
    id: 23,
    question_es: '¿Por qué no veo una opción en el menú?',
    question_en: 'Why is a menu option not visible to me?',
    answer_es: 'La navegación se adapta dinámicamente a los permisos de tu usuario. Si no tienes permiso para un módulo (por ejemplo, Roles o Auditoría), la opción no aparecerá en el menú lateral. Esto no significa que la función haya desaparecido; significa que tu rol actual no tiene acceso a ella.',
    answer_en: 'The navigation bar adapts dynamically to your user permissions. If your role lacks access to a module (such as Roles or Audit Logs), the item is hidden from the sidebar. The feature remains intact but restricted.',
    category_id: 'getting-started',
    tags: ['menu', 'sidebar', 'visibilidad', 'navegacion']
  },
  {
    id: 24,
    question_es: '¿Puedo tener más de un rol?',
    question_en: 'Can I have more than one role?',
    answer_es: 'El sistema permite asociar múltiples roles a un usuario cuando la empresa lo requiere. Los permisos efectivos del usuario serán la suma de los permisos otorgados por todos sus roles activos.',
    answer_en: 'Yes. The system supports assigning multiple roles to a single user if configured. Effective permissions represent the union of all permissions granted across assigned roles.',
    category_id: 'roles-permissions',
    tags: ['multiples roles', 'permisos', 'usuarios']
  },
  {
    id: 25,
    question_es: '¿Qué hago si necesito un permiso que no tengo?',
    question_en: 'What should I do if I need a permission I don\'t have?',
    answer_es: 'Debes comunicarte con el Propietario o Administrador autorizado de tu empresa para que revise tu rol y permisos. No es necesario crear un usuario nuevo; el propietario puede actualizar los permisos de tu rol existente o asignarte uno nuevo.',
    answer_en: 'Contact your company Owner or authorized Administrator to review your assigned roles and permissions. There is no need to create a new user account; the owner can update your role or assign additional permissions directly.',
    category_id: 'roles-permissions',
    tags: ['solicitud', 'propietario', 'permisos']
  }
];

export const helpCategories: HelpCategory[] = [
  {
    id: 'getting-started',
    icon: '🚀',
    title_es: 'Primeros pasos',
    title_en: 'Getting Started',
    description_es: 'Conceptos clave, acceso, navegación y personalización de tu cuenta.',
    description_en: 'Key concepts, login, navigation, and user profile customization.',
    articles: [
      {
        id: 'gs-login',
        title_es: 'Iniciar sesión y recuperación de acceso',
        title_en: 'Logging In & Account Recovery',
        summary_es: 'Cómo acceder a SmartMaintenance Lite y qué hacer si olvidas tu contraseña.',
        summary_en: 'How to log into SmartMaintenance Lite and reset forgotten credentials.',
        content_es: [
          '1. Ingresa a la página de inicio de sesión con tu correo corporativo y contraseña.',
          '2. Si es tu primera vez, asegúrate de que el Administrador de tu empresa haya activado tu cuenta.',
          '3. Si olvidaste tu contraseña, haz clic en "¿Olvidaste tu contraseña?" para recibir un enlace de restablecimiento seguro.',
          '4. Puedes marcar "Recuérdame" para mantener tu sesión activa en dispositivos de confianza.'
        ],
        content_en: [
          '1. Access the login screen with your corporate email and password.',
          '2. If you are a first-time user, verify that your company Administrator has activated your account.',
          '3. If you forgot your password, click "Forgot password?" to receive a secure recovery email.',
          '4. Check "Remember me" on trusted personal workstations.'
        ],
        relatedFaqIds: [1, 21]
      },
      {
        id: 'gs-dashboard',
        title_es: 'Conocer el Dashboard y Métricas Principales',
        title_en: 'Understanding the Dashboard & Key Metrics',
        summary_es: 'Aprende a interpretar los KPIs en tiempo real, alertas críticas y órdenes activas.',
        summary_en: 'Learn how to read real-time KPIs, critical alerts, and active work orders.',
        content_es: [
          'El panel principal te ofrece un resumen visual instantáneo de las operaciones de mantenimiento:',
          '- **Total Equipos & Tasa Activa**: Muestra el inventario total y el porcentaje operativo.',
          '- **Disponibilidad Global**: Porcentaje de tiempo que las máquinas han estado operativas.',
          '- **Órdenes de Trabajo Activas**: Desglose entre órdenes en progreso y órdenes abiertas.',
          '- **Alertas Críticas**: Notificaciones urgentes que requieren atención inmediata.'
        ],
        content_en: [
          'The main dashboard provides an instant operational overview:',
          '- **Total Equipment & Active Rate**: Total machine count and operational percentage.',
          '- **Global Availability**: Uptime percentage across all plant equipment.',
          '- **Active Work Orders**: Breakdown between in-progress and open orders.',
          '- **Critical Alerts**: Urgent notifications requiring immediate supervisor review.'
        ],
        relatedFaqIds: [2]
      },
      {
        id: 'gs-navigation',
        title_es: 'Navegación y atajos rápidos',
        title_en: 'Navigation & Quick Shortcuts',
        summary_es: 'Cómo moverte entre módulos, búsqueda global (Ctrl+K) y menú lateral dinámico.',
        summary_en: 'How to move across modules, global search (Ctrl+K), and dynamic sidebar.',
        content_es: [
          '- **Búsqueda Global (Ctrl+K)**: Presiona `Ctrl+K` (o `Cmd+K` en Mac) para buscar instantáneamente cualquier equipo, orden de trabajo, técnico o reporte.',
          '- **Menú Lateral Adaptativo**: Solo muestra los módulos autorizados para tu rol actual.',
          '- **Cambio de Idioma**: Alterna entre Español e Inglés desde el selector en la esquina superior derecha.'
        ],
        content_en: [
          '- **Global Search (Ctrl+K)**: Press `Ctrl+K` (or `Cmd+K`) to instantly locate machines, work orders, staff, or reports.',
          '- **Adaptive Sidebar**: Dynamically shows only the modules authorized for your active role.',
          '- **Language Toggle**: Switch between English and Spanish via the top header button.'
        ],
        relatedFaqIds: [23]
      },
      {
        id: 'gs-profile',
        title_es: 'Perfil de usuario y preferencias',
        title_en: 'User Profile & Preferences',
        summary_es: 'Configuración de datos personales, avatar, tema claro/oscuro y zona horaria.',
        summary_en: 'Configuring personal details, avatar, dark/light theme, and timezone.',
        content_es: [
          '1. Haz clic en tu avatar en la esquina superior derecha para ir a "Mi Perfil".',
          '2. Puedes actualizar tu nombre, teléfono corporativo y firma digital de aprobación.',
          '3. Cambia entre el modo oscuro y claro utilizando el icono de Sol/Luna en el encabezado.'
        ],
        content_en: [
          '1. Click your user avatar in the top right header to visit "Profile".',
          '2. Update your full name, phone number, and digital approval signature.',
          '3. Toggle Dark / Light mode using the Sun/Moon icon in the top navigation bar.'
        ]
      }
    ]
  },
  {
    id: 'equipment',
    icon: '🏭',
    title_es: 'Equipos',
    title_en: 'Equipment',
    description_es: 'Inventario de maquinaria, fichas técnicas, estado e historial de intervenciones.',
    description_en: 'Machine inventory, technical datasheets, operating status, and history.',
    articles: [
      {
        id: 'eq-register',
        title_es: 'Registrar un nuevo equipo',
        title_en: 'Registering New Equipment',
        summary_es: 'Pasos para dar de alta maquinaria con código, número de serie, ubicación y categoría.',
        summary_en: 'Steps to register machinery with code, serial number, location, and category.',
        content_es: [
          '1. Dirígete a la sección **Equipos** en el menú lateral.',
          '2. Haz clic en el botón azul **+ Nuevo Equipo**.',
          '3. Completa los campos obligatorios: Código de Equipo (único), Nombre, Categoría y Ubicación.',
          '4. Agrega datos técnicos opcionales como Número de Serie, Marca, Modelo y Fecha de Adquisición.',
          '5. Haz clic en **Guardar Equipo** para completar el registro.'
        ],
        content_en: [
          '1. Navigate to **Equipment** in the sidebar.',
          '2. Click the **+ New Equipment** button.',
          '3. Fill in required fields: Unique Equipment Code, Name, Category, and Location.',
          '4. Add optional technical details such as Serial Number, Brand, Model, and Acquisition Date.',
          '5. Click **Save Equipment** to finalize registration.'
        ],
        relatedFaqIds: [2]
      },
      {
        id: 'eq-edit',
        title_es: 'Editar información y ficha técnica',
        title_en: 'Editing Details & Technical Datasheet',
        summary_es: 'Modificar datos operativos, especificaciones y adjuntar documentos técnicos.',
        summary_en: 'Modify operational parameters, specs, and attach technical manuals.',
        content_es: [
          '1. En la lista de equipos, haz clic en el botón **Editar** (icono de lápiz) en la tarjeta del equipo.',
          '2. Modifica los parámetros necesarios como estado operativo, criticidad o notas de mantenimiento.',
          '3. Si cuentas con la ficha técnica, puedes registrar especificaciones de potencia, voltaje y lubricantes recomendados.'
        ],
        content_en: [
          '1. In the equipment list, click **Edit** (pencil icon) on the target machine card.',
          '2. Update operational state, criticality level, or maintenance notes.',
          '3. Specify power, voltage, and recommended lubricant guidelines in the technical specs tab.'
        ]
      },
      {
        id: 'eq-status',
        title_es: 'Consultar estado operativo',
        title_en: 'Checking Operational Status',
        summary_es: 'Significado de los estados Operacional, En Mantenimiento y Fuera de Servicio.',
        summary_en: 'Meaning of Operational, In Maintenance, and Out of Service statuses.',
        content_es: [
          '- **🟢 Operacional**: La máquina está funcionando en condiciones normales.',
          '- **🟡 En Mantenimiento**: El equipo se encuentra bajo intervención preventiva o correctiva programada.',
          '- **🔴 Fuera de Servicio**: Equipo detenido por falla crítica, avería o reemplazo de componentes.'
        ],
        content_en: [
          '- **🟢 Operational**: The equipment is running under standard operating conditions.',
          '- **🟡 In Maintenance**: The machine is currently undergoing scheduled preventive or corrective service.',
          '- **🔴 Out of Service**: Machine halted due to critical failure or component replacement.'
        ]
      },
      {
        id: 'eq-history',
        title_es: 'Consultar historial y trazabilidad de una máquina',
        title_en: 'Inspecting Machine History & Lifecycle',
        summary_es: 'Visualiza todas las intervenciones pasadas, órdenes cerradas, firmas y fotos.',
        summary_en: 'Review past interventions, closed work orders, signatures, and photos.',
        content_es: [
          '1. Haz clic sobre la tarjeta del equipo o en el botón **Ver Detalle**.',
          '2. Selecciona la pestaña **Historial**.',
          '3. Podrás consultar la línea de tiempo completa con fechas, técnicos responsables, tipos de trabajo y evidencias.'
        ],
        content_en: [
          '1. Click on the equipment card or the **View Details** action.',
          '2. Open the **History** tab.',
          '3. Review the complete timeline including dates, technicians, work types, and photo records.'
        ],
        relatedFaqIds: [14, 20]
      },
      {
        id: 'eq-critical',
        title_es: 'Gestionar equipos críticos',
        title_en: 'Managing Critical Equipment',
        summary_es: 'Identificación de activos clave para priorización de mantenimiento y alertas automáticas.',
        summary_en: 'Identifying vital assets for preventive prioritization and automated alerts.',
        content_es: [
          'Los equipos marcados como **Críticos** reciben atención prioritaria en el calendario de mantenimiento.',
          'Cualquier incidencia reportada sobre un equipo crítico genera alertas de alta severidad para los supervisores.'
        ],
        content_en: [
          'Assets tagged as **Critical** receive highest priority in the maintenance scheduler.',
          'Any incident logged for critical equipment triggers immediate supervisor alerts.'
        ]
      }
    ]
  },
  {
    id: 'maintenance',
    icon: '🔧',
    title_es: 'Mantenimiento',
    title_en: 'Maintenance',
    description_es: 'Programación de rutinas, asignación de técnicos, ejecución y aprobación con firma.',
    description_en: 'Routine scheduling, technician assignment, execution, and digital sign-off.',
    articles: [
      {
        id: 'maint-schedule',
        title_es: 'Programar mantenimiento preventivo',
        title_en: 'Scheduling Preventive Maintenance',
        summary_es: 'Cómo planificar rutinas periódicas en el calendario interactivo.',
        summary_en: 'How to plan recurring maintenance routines in the interactive calendar.',
        content_es: [
          '1. Accede al módulo **Calendario**.',
          '2. Haz clic en el día deseado o en **+ Programar Mantenimiento**.',
          '3. Selecciona el equipo, frecuencia (semanal, mensual, trimestral), técnico y actividades a realizar.',
          '4. Guarda la programación para que aparezca en el cronograma de la planta.'
        ],
        content_en: [
          '1. Open the **Calendar** module.',
          '2. Click on the desired date or **+ Schedule Maintenance**.',
          '3. Select machine, frequency (weekly, monthly, quarterly), technician, and task checklist.',
          '4. Save to populate the plant maintenance schedule.'
        ]
      },
      {
        id: 'maint-create-wo',
        title_es: 'Crear una orden de trabajo',
        title_en: 'Creating a Work Order',
        summary_es: 'Generación de órdenes correctivas o preventivas con checklist y prioridad.',
        summary_en: 'Generating corrective or preventive orders with checklists and priority levels.',
        content_es: [
          '1. Ve a **Órdenes de Trabajo** y presiona **+ Nueva Orden**.',
          '2. Asigna título, equipo, tipo (Preventivo/Correctivo), prioridad y fecha límite.',
          '3. Agrega los ítems del checklist de verificación para el técnico.',
          '4. Presiona **Guardar** para emitir la orden.'
        ],
        content_en: [
          '1. Go to **Work Orders** and click **+ New Work Order**.',
          '2. Set title, equipment, type, priority level, and deadline.',
          '3. Add required checklist verification items for the assigned operator.',
          '4. Click **Save** to create the work order.'
        ],
        relatedFaqIds: [7, 8]
      },
      {
        id: 'maint-assign',
        title_es: 'Asignar técnico responsable',
        title_en: 'Assigning a Responsible Technician',
        summary_es: 'Distribución de carga de trabajo entre el personal de mantenimiento.',
        summary_en: 'Workload distribution across the maintenance workforce.',
        content_es: [
          'Al editar o crear una orden, puedes seleccionar el técnico adecuado según su especialidad (mecánica, eléctrica, instrumentación).',
          'El técnico recibirá una notificación en su panel indicando la nueva orden asignada.'
        ],
        content_en: [
          'Select the appropriate specialist (mechanical, electrical, instrumentation) in the work order form.',
          'The technician immediately receives an in-app notification with assignment details.'
        ],
        relatedFaqIds: [10]
      },
      {
        id: 'maint-execute',
        title_es: 'Ejecutar mantenimiento y checklist',
        title_en: 'Executing Maintenance & Checklist',
        summary_es: 'Paso a paso para marcar actividades realizadas y registrar horas de intervención.',
        summary_en: 'Step-by-step guide to check off completed items and log labor hours.',
        content_es: [
          '1. El técnico abre la orden asignada y hace clic en **Iniciar Mantenimiento** (estado pasa a En Ejecución).',
          '2. Marca cada ítem del checklist a medida que completa la inspección.',
          '3. Registra notas técnicas y observaciones sobre el estado de los componentes.',
          '4. Adjunta evidencias fotográficas del antes y después.'
        ],
        content_en: [
          '1. The technician opens the order and clicks **Start Maintenance** (status changes to In Progress).',
          '2. Checks off completed items in the step-by-step checklist.',
          '3. Adds technical notes and diagnostic remarks.',
          '4. Captures before and after photo evidence.'
        ],
        relatedFaqIds: [10, 11]
      },
      {
        id: 'maint-complete',
        title_es: 'Completar orden y solicitar revisión',
        title_en: 'Completing Order & Requesting Review',
        summary_es: 'Cierre operativo de la orden para que pase a estado En Revisión.',
        summary_en: 'Operational order wrap-up and transitioning to In Review state.',
        content_es: [
          'Una vez finalizadas todas las actividades y adjuntas las evidencias, el técnico presiona **Finalizar Trabajo**.',
          'La orden pasa a estado **En Revisión** para que el supervisor o jefe de taller proceda a su aprobación.'
        ],
        content_en: [
          'Once all tasks and photos are submitted, click **Finish Work**.',
          'The order moves to **In Review** status awaiting supervisor sign-off.'
        ],
        relatedFaqIds: [8, 10]
      },
      {
        id: 'maint-approve',
        title_es: 'Aprobar mantenimiento con firma digital',
        title_en: 'Approving Maintenance with Digital Signature',
        summary_es: 'Validación técnica por supervisores y registro de firma electrónica inmutable.',
        summary_en: 'Technical validation by supervisors and immutable signature storage.',
        content_es: [
          '1. El supervisor revisa las actividades completadas y evidencias fotográficas.',
          '2. Si todo cumple con los estándares, presiona **Aprobar Orden**.',
          '3. Dibuja o confirma su firma digital de conformidad.',
          '4. La orden queda oficialmente **Completada** con registro en la bitácora de auditoría.'
        ],
        content_en: [
          '1. The supervisor inspects completed checklist items and photo evidence.',
          '2. If standards are satisfied, clicks **Approve Work Order**.',
          '3. Draws or confirms their digital signature.',
          '4. The order is officially marked **Completed** and logged in the audit ledger.'
        ],
        relatedFaqIds: [15, 16]
      }
    ]
  },
  {
    id: 'work-orders',
    icon: '📋',
    title_es: 'Órdenes de trabajo',
    title_en: 'Work Orders',
    description_es: 'Ciclo de vida, estados, prioridades, asignaciones y seguimiento de OT.',
    description_en: 'Lifecycle, statuses, priority management, and work order tracking.',
    articles: [
      {
        id: 'wo-statuses',
        title_es: 'Estados de una orden de trabajo',
        title_en: 'Work Order Statuses & Lifecycle',
        summary_es: 'Explicación del flujo: Pendiente → Asignada → En Ejecución → En Revisión → Completada.',
        summary_en: 'Workflow guide: Pending → Assigned → In Progress → In Review → Completed.',
        content_es: [
          '- **Pendiente**: Orden creada recientemente, aún sin técnico asignado.',
          '- **Asignada**: Técnico asignado para ejecutar el trabajo.',
          '- **En Ejecución**: El técnico está interviniendo la máquina en planta.',
          '- **En Revisión**: Trabajo finalizado en espera de firma y aprobación de supervisor.',
          '- **Completada**: Trabajo aprobado y archivado con registro de trazabilidad.',
          '- **Cancelada**: Orden descartada por duplicidad o cambio de plan.'
        ],
        content_en: [
          '- **Pending**: Newly created order awaiting technician assignment.',
          '- **Assigned**: Responsible technician assigned.',
          '- **In Progress**: Technician is actively servicing the machine.',
          '- **In Review**: Task completed by technician, awaiting supervisor signature.',
          '- **Completed**: Formally approved with digital signature and audit trace.',
          '- **Cancelled**: Order revoked due to duplication or schedule changes.'
        ],
        relatedFaqIds: [8]
      },
      {
        id: 'wo-priorities',
        title_es: 'Niveles de prioridad',
        title_en: 'Priority Levels & SLAs',
        summary_es: 'Cómo clasificar órdenes en Baja, Media, Alta o Crítica según el impacto.',
        summary_en: 'Classifying orders into Low, Medium, High, or Critical by plant impact.',
        content_es: [
          '- **Baja**: Mantenimientos menores o ajustes estéticos que no afectan la producción.',
          '- **Media**: Rutinas estándar preventivas con holgura en el cronograma.',
          '- **Alta**: Equipos que presentan desgaste acelerado o riesgo de paro.',
          '- **Crítica**: Máquina detenida en línea de producción que requiere intervención inmediata.'
        ],
        content_en: [
          '- **Low**: Minor adjustments or cosmetic tune-ups not affecting output.',
          '- **Medium**: Standard preventive routines with flexible timeline.',
          '- **High**: Assets showing rapid wear or downtime risk.',
          '- **Critical**: Production line halt requiring emergency repair.'
        ]
      },
      {
        id: 'wo-create-edit',
        title_es: 'Crear y editar órdenes',
        title_en: 'Creating & Editing Work Orders',
        summary_es: 'Requisitos de permisos y campos necesarios para gestionar órdenes.',
        summary_en: 'Permission prerequisites and required fields for order management.',
        content_es: [
          'Recuerda que para modificar una orden existente requieres permiso de escritura en el módulo de Órdenes de Trabajo.',
          'Puedes actualizar fechas programadas, notas operativas y lista de chequeo en cualquier momento antes de la aprobación final.'
        ],
        content_en: [
          'Remember that editing an existing order requires write permission in the Work Orders module.',
          'You can update deadlines, checklist activities, and notes at any time prior to final approval.'
        ],
        relatedFaqIds: [7, 9]
      },
      {
        id: 'wo-tracking',
        title_es: 'Seguimiento y filtros avanzados',
        title_en: 'Order Tracking & Advanced Filters',
        summary_es: 'Filtra órdenes por estado, prioridad, técnico, máquina o rango de fechas.',
        summary_en: 'Filter orders by status, priority, technician, machine, or date range.',
        content_es: [
          'Utiliza los filtros de la barra superior para localizar rápidamente órdenes atrasadas o filtrar por técnicos específicos.',
          'Puedes alternar entre vista de tabla detallada y vista de tarjetas Kanban.'
        ],
        content_en: [
          'Use top filter chips to quickly surface overdue orders or isolate specific operators.',
          'Toggle between detailed table view and Kanban board view.'
        ]
      }
    ]
  },
  {
    id: 'evidences',
    icon: '📷',
    title_es: 'Evidencias',
    title_en: 'Evidences',
    description_es: 'Captura fotográfica móvil, optimización de imágenes y registro visual.',
    description_en: 'Mobile photo capture, client-side compression, and visual records.',
    articles: [
      {
        id: 'evi-take',
        title_es: 'Tomar fotografías desde el celular',
        title_en: 'Taking Photos via Mobile Device',
        summary_es: 'Uso de la cámara del dispositivo móvil para adjuntar evidencias en tiempo real.',
        summary_en: 'Using your mobile camera to attach real-time photo evidence.',
        content_es: [
          '1. Al estar en la orden o actividad, presiona el botón **+ Adjuntar Foto**.',
          '2. En dispositivos móviles, el sistema te ofrecerá la opción de abrir la cámara directamente.',
          '3. Captura la foto del componente o máquina intervenida.',
          '4. Añade un comentario descriptivo y guarda la evidencia.'
        ],
        content_en: [
          '1. In the active work order or checklist task, tap **+ Attach Photo**.',
          '2. On mobile devices, the browser directly prompts your camera.',
          '3. Snap a clear photo of the serviced component.',
          '4. Add an explanatory caption and save the evidence.'
        ],
        relatedFaqIds: [11]
      },
      {
        id: 'evi-upload',
        title_es: 'Subir fotografías desde la computadora',
        title_en: 'Uploading Photos from Desktop',
        summary_es: 'Carga de archivos JPG, PNG y WebP desde el explorador de archivos.',
        summary_en: 'Uploading JPG, PNG, and WebP files from desktop storage.',
        content_es: [
          'Puedes arrastrar y soltar imágenes en el área de carga o hacer clic para seleccionar archivos de tu equipo.',
          'Formatos admitidos: JPEG, PNG, WebP con procesamiento instantáneo.'
        ],
        content_en: [
          'Drag and drop images directly into the upload dropzone or click to browse files.',
          'Supported file formats: JPEG, PNG, WebP with instant client compression.'
        ],
        relatedFaqIds: [11]
      },
      {
        id: 'evi-optimization',
        title_es: 'Optimización y compresión de imágenes',
        title_en: 'Image Optimization & Compression',
        summary_es: 'Cómo el sistema reduce el peso de las imágenes manteniendo la calidad técnica.',
        summary_en: 'How the platform compresses image payloads while maintaining technical clarity.',
        content_es: [
          'SmartMaintenance Lite realiza una compresión inteligente en el navegador del usuario antes de la transmisión.',
          'Esto garantiza una velocidad de carga ultrarrápida incluso con conexiones de red móvil 3G/4G en planta, reduciendo el consumo de datos y almacenamiento.'
        ],
        content_en: [
          'SmartMaintenance Lite performs smart client-side compression before network transfer.',
          'This ensures blazing-fast upload speeds even on 3G/4G plant connections while conserving cloud storage.'
        ],
        relatedFaqIds: [12]
      },
      {
        id: 'evi-view',
        title_es: 'Consultar y descargar evidencias',
        title_en: 'Viewing & Exporting Evidences',
        summary_es: 'Galería de fotos por orden de trabajo con visor interactivo en alta resolución.',
        summary_en: 'Photo gallery per work order with high-res lightbox viewer.',
        content_es: [
          'Haz clic en cualquier miniatura de evidencia para abrir el visor ampliado.',
          'Las evidencias quedan vinculadas permanentemente al historial de la máquina y al reporte en PDF.'
        ],
        content_en: [
          'Click any thumbnail to open the full-screen photo modal.',
          'Evidence items are permanently linked to machine history and included in PDF reports.'
        ],
        relatedFaqIds: [14, 17]
      }
    ]
  },
  {
    id: 'incidents',
    icon: '⚠️',
    title_es: 'Incidencias',
    title_en: 'Incidents',
    description_es: 'Reporte de anomalías, niveles de severidad y conversión en órdenes de trabajo.',
    description_en: 'Anomaly ticketing, severity scoring, and conversion into work orders.',
    articles: [
      {
        id: 'inc-report',
        title_es: 'Reportar una falla o anomalía',
        title_en: 'Reporting a Breakdown or Failure',
        summary_es: 'Cómo registrar una incidencia en segundos desde cualquier puesto de trabajo.',
        summary_en: 'How to log a failure ticket in seconds from any plant workstation.',
        content_es: [
          '1. Ve a **Incidencias** y presiona **+ Reportar Falla**.',
          '2. Selecciona la máquina afectada.',
          '3. Describe el síntoma (ej. fuga de aceite, ruido anormal en rodamientos, calentamiento excesivo).',
          '4. Selecciona la severidad (Baja, Media, Alta, Crítica) y adjunta una foto si es posible.',
          '5. Presiona **Enviar Reporte**.'
        ],
        content_en: [
          '1. Go to **Incidents** and click **+ Report Breakdown**.',
          '2. Pick the affected equipment.',
          '3. Describe the symptom (e.g., oil leak, abnormal bearing noise, excessive heat).',
          '4. Assign severity (Low, Medium, High, Critical) and attach a photo.',
          '5. Click **Submit Incident**.'
        ],
        relatedFaqIds: [13]
      },
      {
        id: 'inc-convert',
        title_es: 'Convertir incidencia en Orden de Trabajo',
        title_en: 'Converting Incidents to Work Orders',
        summary_es: 'Flujo para transformar una falla reportada en una orden correctiva asignada.',
        summary_en: 'Workflow to convert reported tickets into assigned corrective work orders.',
        content_es: [
          'Los supervisores pueden revisar las incidencias activas y presionar **Generar OT**.',
          'La información del equipo, descripción y fotos se transferirán automáticamente a la nueva orden de trabajo.'
        ],
        content_en: [
          'Supervisors can review active incident tickets and click **Generate Work Order**.',
          'Equipment, description, and photos automatically carry over to the new work order.'
        ]
      },
      {
        id: 'inc-status',
        title_es: 'Estados y seguimiento de incidencias',
        title_en: 'Incident Lifecycle & Follow-up',
        summary_es: 'Abierta → En Tratamiento → Resuelta → Cerrada.',
        summary_en: 'Open → In Triage → Resolved → Closed.',
        content_es: [
          '- **Abierta**: Incidencia recién reportada pendiente de evaluación.',
          '- **En Tratamiento**: Se ha generado una orden o un técnico está revisando la máquina.',
          '- **Resuelta**: La causa raíz fue subsanada y se verificó el funcionamiento.',
          '- **Cerrada**: Incidencia archivada en el historial de la máquina.'
        ],
        content_en: [
          '- **Open**: Newly filed issue awaiting supervisor triage.',
          '- **In Triage**: Work order spawned or technician dispatched.',
          '- **Resolved**: Root cause fixed and operation verified.',
          '- **Closed**: Archived into equipment history ledger.'
        ]
      }
    ]
  },
  {
    id: 'reports',
    icon: '📊',
    title_es: 'Reportes',
    title_en: 'Reports',
    description_es: 'Generación de informes personalizados, filtros, gráficos e indicadores de mantenimiento.',
    description_en: 'Custom report generation, machine filtering, trend charts, and KPIs.',
    articles: [
      {
        id: 'rep-create',
        title_es: 'Crear un reporte de mantenimiento',
        title_en: 'Creating a Maintenance Report',
        summary_es: 'Configura reportes específicos por fecha, tipo y formato de exportación.',
        summary_en: 'Configure customized reports by date range, type, and export format.',
        content_es: [
          '1. Entra al módulo **Reportes** en el menú lateral.',
          '2. Haz clic en **+ Generar Reporte**.',
          '3. Asigna un título representativo (ej: "Mantenimiento Compresores Planta A - Agosto 2026").',
          '4. Selecciona el rango de fechas a evaluar.'
        ],
        content_en: [
          '1. Go to **Reports** in the sidebar.',
          '2. Click **+ Generate Report**.',
          '3. Provide a clear title (e.g., "Plant A Compressors Maintenance - August 2026").',
          '4. Select the evaluation date range.'
        ],
        relatedFaqIds: [17, 18]
      },
      {
        id: 'rep-select-machines',
        title_es: 'Seleccionar equipos y filtros avanzados',
        title_en: 'Selecting Equipment & Advanced Filters',
        summary_es: 'Cómo elegir máquinas individuales, categorías completas o áreas de planta.',
        summary_en: 'How to select individual machines, full categories, or plant areas.',
        content_es: [
          'En el modal de reporte, puedes marcar la casilla "Todos los equipos" o seleccionar manualmente sólo las máquinas que te interesen.',
          'Esto permite crear reportes específicos y comparativos entre líneas de producción.'
        ],
        content_en: [
          'In the report configuration modal, check "All equipment" or manually select target machines.',
          'This facilitates focused comparative analytics between production lines.'
        ],
        relatedFaqIds: [18]
      },
      {
        id: 'rep-metrics-charts',
        title_es: 'Indicadores (KPIs) y gráficos de tendencias',
        title_en: 'KPI Metrics & Trend Analytics',
        summary_es: 'Interpretación de MTTR, MTBF, cumplimiento de planes preventivos y gráficos.',
        summary_en: 'Interpreting MTTR, MTBF, preventive compliance rates, and trend charts.',
        content_es: [
          '- **Cumplimiento Preventivo**: % de órdenes preventivas cerradas a tiempo vs programadas.',
          '- **MTTR (Mean Time to Repair)**: Tiempo promedio en resolver una avería.',
          '- **MTBF (Mean Time Between Failures)**: Tiempo medio entre fallas de un equipo.',
          '- **Gráfico de Evolución**: Comparativa mensual de mantenimientos correctivos vs preventivos.'
        ],
        content_en: [
          '- **Preventive Compliance**: % of preventive orders completed on time vs scheduled.',
          '- **MTTR (Mean Time to Repair)**: Average duration required to fix breakdowns.',
          '- **MTBF (Mean Time Between Failures)**: Average operational duration between failures.',
          '- **Trend Charts**: Monthly comparative evolution between corrective and preventive work.'
        ],
        relatedFaqIds: [19]
      },
      {
        id: 'rep-export',
        title_es: 'Exportar a PDF, Excel y CSV',
        title_en: 'Exporting to PDF, Excel & CSV',
        summary_es: 'Descarga informes ejecutivos con firmas digitales y evidencias fotográficas.',
        summary_en: 'Download executive reports including digital signatures and photos.',
        content_es: [
          'SmartMaintenance Lite permite exportar reportes en tres formatos:',
          '- **PDF**: Informe formal con membrete, gráficos, firmas y evidencias listo para auditorías.',
          '- **Excel (XLSX)**: Tablas dinámicas y datos en bruto para análisis contable o técnico.',
          '- **CSV**: Formato universal para importar a sistemas ERP o BI.'
        ],
        content_en: [
          'SmartMaintenance Lite supports three export formats:',
          '- **PDF**: Formal report with letterhead, charts, signatures, and photos ready for compliance audits.',
          '- **Excel (XLSX)**: Pivot tables and raw datasets for engineering and financial analysis.',
          '- **CSV**: Universal data interchange format for ERP or BI pipelines.'
        ],
        relatedFaqIds: [17]
      }
    ]
  },
  {
    id: 'personnel',
    icon: '👥',
    title_es: 'Personal',
    title_en: 'Staff & Users',
    description_es: 'Gestión de usuarios, perfiles, asignación de roles y estados activo/inactivo.',
    description_en: 'User management, profiles, role assignment, and active/inactive status.',
    articles: [
      {
        id: 'per-users',
        title_es: 'Consultar y crear usuarios',
        title_en: 'Viewing & Creating Users',
        summary_es: 'Cómo invitar a nuevos colaboradores a la plataforma de la empresa.',
        summary_en: 'How to invite new team members into your company workspace.',
        content_es: [
          '1. Ve a la sección **Técnicos / Personal**.',
          '2. Haz clic en **+ Nuevo Usuario**.',
          '3. Ingresa nombre completo, correo corporativo y teléfono.',
          '4. Selecciona el rol inicial asignado (ej. Técnico, Supervisor).',
          '5. El usuario recibirá sus credenciales de acceso.'
        ],
        content_en: [
          '1. Go to **Staff / Personnel**.',
          '2. Click **+ New User**.',
          '3. Enter full name, corporate email, and phone.',
          '4. Choose their starting role (e.g., Technician, Supervisor).',
          '5. The user will receive their login credentials.'
        ]
      },
      {
        id: 'per-assign-roles',
        title_es: 'Asignar y cambiar roles de un usuario',
        title_en: 'Assigning & Changing User Roles',
        summary_es: 'Modificar los privilegios operativos de un usuario mediante asignación de rol.',
        summary_en: 'Updating operational privileges via role assignment.',
        content_es: [
          'Para cambiar las capacidades de un usuario, edita su perfil y selecciona el rol deseado en el selector.',
          'Los cambios de permisos se aplican de inmediato en su próxima solicitud.'
        ],
        content_en: [
          'To alter a user\'s abilities, edit their profile and select the new role.',
          'Permission updates apply immediately on subsequent requests.'
        ],
        relatedFaqIds: [5, 24, 25]
      },
      {
        id: 'per-status',
        title_es: 'Activar o desactivar usuarios',
        title_en: 'Activating & Deactivating Users',
        summary_es: 'Control seguro de acceso cuando un miembro del equipo cambia de puesto o deja la empresa.',
        summary_en: 'Secure access control when staff members leave or change duties.',
        content_es: [
          'En lugar de eliminar un usuario y perder su historial de órdenes y firmas pasadas, puedes **Desactivarlo**.',
          'Un usuario inactivo no puede iniciar sesión, pero todas sus intervenciones históricas permanecen intactas en las auditorías.'
        ],
        content_en: [
          'Instead of deleting accounts and losing past signature history, **Deactivate** the user.',
          'Deactivated users cannot log in, while their historical work orders and audit logs stay fully intact.'
        ]
      }
    ]
  },
  {
    id: 'roles-permissions',
    icon: '🔐',
    title_es: 'Roles y permisos',
    title_en: 'Roles & Permissions',
    description_es: 'Gobernanza de acceso RBAC, matriz de permisos y exclusividad de propietario.',
    description_en: 'RBAC governance, permission matrix, and owner exclusivity.',
    articles: [
      {
        id: 'rp-what-are-roles',
        title_es: '¿Qué son los roles y cómo funcionan?',
        title_en: 'What are Roles & How RBAC Works',
        summary_es: 'Modelo de control de acceso basado en roles para seguridad industrial.',
        summary_en: 'Role-Based Access Control model for industrial compliance and security.',
        content_es: [
          'Los roles agrupan permisos específicos para módulos del sistema.',
          'Permiten que técnicos, supervisores y auditores accedan únicamente a la información y herramientas que necesitan para su trabajo diario.'
        ],
        content_en: [
          'Roles group specific capabilities across system modules.',
          'They ensure technicians, supervisors, and auditors only access tools necessary for their duties.'
        ],
        relatedFaqIds: [3, 4]
      },
      {
        id: 'rp-create-role',
        title_es: 'Crear un rol personalizado',
        title_en: 'Creating a Custom Role',
        summary_es: 'Función exclusiva del Propietario para diseñar roles a la medida.',
        summary_en: 'Exclusive Owner capability to tailor custom enterprise roles.',
        content_es: [
          '1. Como Propietario de la empresa, accede a la sección **Roles y Permisos**.',
          '2. Haz clic en **+ Nuevo Rol**.',
          '3. Asigna un nombre (ej. "Coordinador de Calidad") y descripción.',
          '4. Abre la Matriz de Permisos para configurar privilegios exactos.'
        ],
        content_en: [
          '1. As Company Owner, navigate to **Roles & Permissions**.',
          '2. Click **+ New Role**.',
          '3. Assign a role name (e.g., "Quality Coordinator") and description.',
          '4. Open the Permission Matrix to configure exact privileges.'
        ],
        relatedFaqIds: [4, 6]
      },
      {
        id: 'rp-matrix',
        title_es: 'Configurar la Matriz de Permisos',
        title_en: 'Configuring the Permissions Matrix',
        summary_es: 'Lectura, Escritura, Eliminación y Aprobación por cada módulo.',
        summary_en: 'Read, Write, Delete, and Approve permissions per module.',
        content_es: [
          'La matriz te permite activar casillas individuales por módulo:',
          '- **Lectura (Read)**: Permite consultar listas y detalles.',
          '- **Escritura (Write)**: Permite crear y modificar registros.',
          '- **Eliminación (Delete)**: Permite borrar o archivar registros.',
          '- **Aprobación (Approve)**: Permite autorizar órdenes y plasmar firma digital.'
        ],
        content_en: [
          'The matrix lets you toggle granular privileges per module:',
          '- **Read**: View lists and details.',
          '- **Write**: Create and edit records.',
          '- **Delete**: Remove or archive items.',
          '- **Approve**: Authorize work orders and affix digital signatures.'
        ],
        relatedFaqIds: [9, 15, 22]
      }
    ]
  },
  {
    id: 'alerts',
    icon: '🔔',
    title_es: 'Alertas',
    title_en: 'Alerts & Notifications',
    description_es: 'Centro de notificaciones, alertas de mantenimiento, averías urgentes y avisos.',
    description_en: 'Notification center, maintenance alarms, urgent breakdowns, and system alerts.',
    articles: [
      {
        id: 'alt-maint',
        title_es: 'Alertas de mantenimiento y vencimientos',
        title_en: 'Maintenance & Due Date Alerts',
        summary_es: 'Avisos automáticos cuando una orden está próxima a vencer o atrasada.',
        summary_en: 'Automated warnings when work orders are nearing deadlines or overdue.',
        content_es: [
          'El sistema monitorea las fechas límites de las órdenes de trabajo.',
          'Si una orden no ha sido completada en la fecha programada, emite una alerta amarilla o roja en el Centro de Notificaciones.'
        ],
        content_en: [
          'The system tracks work order deadlines continuously.',
          'If an order is not completed on schedule, it triggers visual alerts in the Notification Center.'
        ]
      },
      {
        id: 'alt-incidents',
        title_es: 'Alertas de incidencias críticas',
        title_en: 'Critical Incident Alarms',
        summary_es: 'Notificación instantánea cuando un operario reporta una falla severa.',
        summary_en: 'Instant notifications when an operator logs a high-severity breakdown.',
        content_es: [
          'Al reportar una incidencia de severidad Alta o Crítica, los supervisores reciben un aviso prioritario.',
          'Haz clic en la campana del encabezado para ver las alertas no leídas y acceder directamente al detalle.'
        ],
        content_en: [
          'High or Critical severity incident reports instantly flag notifications to supervisors.',
          'Click the header bell icon to inspect unread alerts and open details immediately.'
        ],
        relatedFaqIds: [13]
      }
    ]
  },
  {
    id: 'audit',
    icon: '🕵️',
    title_es: 'Auditoría',
    title_en: 'Audit & Compliance',
    description_es: 'Bitácora inmutable, trazabilidad de procesos, firmas digitales y cumplimiento ISO.',
    description_en: 'Immutable logs, process traceability, digital signatures, and ISO audit trail.',
    articles: [
      {
        id: 'aud-log',
        title_es: 'Bitácora de auditoría (Audit Log)',
        title_en: 'Audit Log & Activity Ledger',
        summary_es: 'Registro de todas las acciones: quién, qué, cuándo y desde qué IP.',
        summary_en: 'Immutable record of actions: who, what, when, and IP address origin.',
        content_es: [
          'La bitácora de auditoría registra de forma inmutable cada creación, edición, eliminación y aprobación.',
          'Garantiza total transparencia para auditorías de calidad y seguridad industrial.'
        ],
        content_en: [
          'The audit ledger immutably logs every creation, update, deletion, and approval event.',
          'Ensures full compliance with industrial security and quality standards.'
        ],
        relatedFaqIds: [20]
      },
      {
        id: 'aud-traceability',
        title_es: 'Trazabilidad completa de punta a punta',
        title_en: 'End-to-End Process Traceability',
        summary_es: 'Cadena de custodia desde la detección de una falla hasta la aprobación final.',
        summary_en: 'Chain of custody from breakdown detection to final sign-off.',
        content_es: [
          'La trazabilidad une: Reporte de Incidencia → Orden de Trabajo → Checklist de Técnico → Fotos → Aprobación con Firma.',
          'Permite reconstruir cualquier evento histórico con exactitud cronológica.'
        ],
        content_en: [
          'Traceability connects: Incident Ticket → Work Order → Technician Checklist → Photos → Supervisor Signature.',
          'Enables instant reconstruction of historical maintenance events.'
        ],
        relatedFaqIds: [16, 20]
      },
      {
        id: 'aud-signatures',
        title_es: 'Firmas digitales y validez legal',
        title_en: 'Digital Signatures & Compliance Validity',
        summary_es: 'Almacenamiento seguro de firmas manuscritas digitalizadas con marca de tiempo UTC.',
        summary_en: 'Secure storage of digital signatures with UTC timestamps.',
        content_es: [
          'Las firmas asociadas a las órdenes de trabajo se conservan con cifrado y marcas de tiempo UTC.',
          'Se incorporan automáticamente en los reportes exportables en PDF.'
        ],
        content_en: [
          'Signatures linked to work orders are stored securely with UTC timestamps.',
          'They are automatically embedded into exported compliance PDF reports.'
        ],
        relatedFaqIds: [16]
      }
    ]
  }
];

export const contextualRoutesMap: Record<string, ContextualHelpMapping> = {
  '/work-orders': {
    routePattern: '/work-orders',
    topic_es: '¿Cómo gestionar órdenes de trabajo?',
    topic_en: 'How to manage Work Orders?',
    description_es: 'Guía paso a paso para crear, asignar, ejecutar y aprobar órdenes de mantenimiento.',
    description_en: 'Step-by-step guide to create, assign, execute, and sign off maintenance orders.',
    primaryArticleId: 'wo-statuses',
    primaryCategoryId: 'work-orders',
    quickTips_es: [
      'Usa el botón "+ Nueva Orden" para registrar un trabajo preventivo o correctivo.',
      'Asigna un técnico responsable para que reciba la notificación inmediata.',
      'El técnico debe marcar los ítems del checklist y adjuntar evidencias fotográficas.',
      'Para finalizar, un supervisor debe validar y estampar su firma digital.'
    ],
    quickTips_en: [
      'Use "+ New Work Order" to create preventive or corrective tasks.',
      'Assign a technician so they receive an instant notification.',
      'The operator completes checklist items and attaches photo evidence.',
      'To conclude, a supervisor validates and affixes their digital signature.'
    ],
    suggestedFaqIds: [7, 8, 9, 10, 15]
  },
  '/reports': {
    routePattern: '/reports',
    topic_es: '¿Cómo seleccionar equipos y generar reportes?',
    topic_en: 'How to select equipment and generate reports?',
    description_es: 'Guía para filtrar máquinas, definir rangos de fechas y exportar reportes en PDF/Excel.',
    description_en: 'Guide to filter machines, define date ranges, and export PDF/Excel reports.',
    primaryArticleId: 'rep-select-machines',
    primaryCategoryId: 'reports',
    quickTips_es: [
      'Puedes seleccionar máquinas específicas o todas las de una categoría.',
      'Elige el rango de fechas (ej: último mes, trimestre o rango personalizado).',
      'Selecciona el formato de exportación: PDF con firmas o Excel/CSV para datos crudos.',
      'Los gráficos calculan automáticamente MTTR, MTBF y cumplimiento preventivo.'
    ],
    quickTips_en: [
      'Select specific equipment or all machines in a category.',
      'Choose the date range (e.g., last month, quarter, or custom).',
      'Choose export format: PDF with signatures or Excel/CSV for raw datasets.',
      'Charts automatically compute MTTR, MTBF, and preventive compliance.'
    ],
    suggestedFaqIds: [17, 18, 19]
  },
  '/roles': {
    routePattern: '/roles',
    topic_es: '¿Cómo funcionan los roles y permisos?',
    topic_en: 'How do roles and permissions work?',
    description_es: 'Gobernanza RBAC exclusiva del Propietario para configurar la matriz de permisos.',
    description_en: 'Owner-exclusive RBAC governance to configure granular permission matrices.',
    primaryArticleId: 'rp-matrix',
    primaryCategoryId: 'roles-permissions',
    quickTips_es: [
      'Solo el Propietario de la empresa tiene autorización para crear y editar roles.',
      'La matriz permite definir permisos de Lectura, Escritura, Eliminación y Aprobación por módulo.',
      'Los cambios en los roles se aplican inmediatamente a todos los usuarios asignados.',
      'Un usuario puede tener múltiples roles combinados.'
    ],
    quickTips_en: [
      'Only the Company Owner is authorized to create and modify roles.',
      'The matrix configures Read, Write, Delete, and Approve permissions per module.',
      'Role updates apply immediately to all assigned users.',
      'A user can have multiple complementary roles.'
    ],
    suggestedFaqIds: [3, 4, 5, 6, 22, 24]
  },
  '/equipment': {
    routePattern: '/equipment',
    topic_es: '¿Cómo administrar el inventario de equipos?',
    topic_en: 'How to manage equipment inventory?',
    description_es: 'Registro de maquinaria, fichas técnicas, estado operacional e historial de intervenciones.',
    description_en: 'Machine registration, technical specs, operational status, and maintenance history.',
    primaryArticleId: 'eq-register',
    primaryCategoryId: 'equipment',
    quickTips_es: [
      'Registra cada equipo con un código único y número de serie.',
      'Consulta la hoja de vida e historial completo haciendo clic en "Ver Detalle".',
      'Marca como "Críticos" los equipos vitales para priorizar sus mantenimientos.',
      'Mantén actualizado el estado: Operacional, En Mantenimiento o Fuera de Servicio.'
    ],
    quickTips_en: [
      'Register each machine with a unique identifier code and serial number.',
      'Inspect historical logs by clicking "View Details".',
      'Tag vital assets as "Critical" to prioritize preventive scheduling.',
      'Keep operational status updated: Operational, In Maintenance, or Out of Service.'
    ],
    suggestedFaqIds: [2, 14, 21]
  },
  '/calendar': {
    routePattern: '/calendar',
    topic_es: '¿Cómo programar mantenimientos en el calendario?',
    topic_en: 'How to schedule maintenance in the calendar?',
    description_es: 'Planificación preventiva visual para equilibrar la carga de trabajo técnica.',
    description_en: 'Visual preventive scheduling to balance workforce workload.',
    primaryArticleId: 'maint-schedule',
    primaryCategoryId: 'maintenance',
    quickTips_es: [
      'Haz clic en cualquier día del calendario para agregar una rutina preventiva.',
      'Define la frecuencia periódica y asigna los técnicos correspondientes.',
      'Las órdenes generadas aparecerán automáticamente en el listado de trabajo.'
    ],
    quickTips_en: [
      'Click any calendar date to schedule a preventive routine.',
      'Set recurring frequencies and assign responsible operators.',
      'Generated orders populate the work orders list automatically.'
    ],
    suggestedFaqIds: [7, 8, 10]
  },
  '/incidents': {
    routePattern: '/incidents',
    topic_es: '¿Cómo reportar y gestionar fallas?',
    topic_en: 'How to report and manage breakdowns?',
    description_es: 'Reporte rápido de averías con fotos y conversión a órdenes de trabajo correctivas.',
    description_en: 'Quick failure ticketing with photo evidence and conversion to corrective orders.',
    primaryArticleId: 'inc-report',
    primaryCategoryId: 'incidents',
    quickTips_es: [
      'Cualquier usuario con permiso puede reportar una anomalía en segundos.',
      'Indica la máquina, severidad (Baja a Crítica) y adjunta una fotografía del fallo.',
      'El supervisor puede convertir la incidencia en una Orden de Trabajo con un clic.'
    ],
    quickTips_en: [
      'Any authorized user can log an incident in seconds.',
      'Specify machine, severity (Low to Critical), and attach failure photos.',
      'Supervisors can convert tickets into Work Orders with one click.'
    ],
    suggestedFaqIds: [13, 11, 12]
  },
  '/personnel': {
    routePattern: '/personnel',
    topic_es: '¿Cómo gestionar usuarios y personal técnico?',
    topic_en: 'How to manage staff and technical users?',
    description_es: 'Altas de colaboradores, asignación de roles y control de estado de cuentas.',
    description_en: 'User onboarding, role assignment, and account status controls.',
    primaryArticleId: 'per-users',
    primaryCategoryId: 'personnel',
    quickTips_es: [
      'Invita a nuevos usuarios ingresando su correo y asignando su rol inicial.',
      'Para retirar el acceso sin perder firmas históricas, desactiva la cuenta del usuario.',
      'Los permisos se administran mediante la asignación de roles.'
    ],
    quickTips_en: [
      'Invite new users with corporate email and initial role.',
      'To revoke access without losing historical audit signatures, deactivate the account.',
      'Permissions are managed via role assignments.'
    ],
    suggestedFaqIds: [5, 24, 25]
  },
  '/alerts': {
    routePattern: '/alerts',
    topic_es: '¿Cómo interpretar alertas y notificaciones?',
    topic_en: 'How to read alerts and notifications?',
    description_es: 'Monitoreo de órdenes vencidas, incidencias urgentes y avisos del sistema.',
    description_en: 'Monitoring overdue orders, critical incidents, and system alerts.',
    primaryArticleId: 'alt-maint',
    primaryCategoryId: 'alerts',
    quickTips_es: [
      'Las alertas críticas indican máquinas paradas o incidencias urgentes.',
      'Las alertas amarillas avisan sobre órdenes de trabajo próximas a vencer.',
      'Puedes marcar alertas como leídas individualmente o en bloque.'
    ],
    quickTips_en: [
      'Critical red alerts indicate machine breakdowns or urgent incidents.',
      'Yellow warnings inform of impending work order deadlines.',
      'Mark alerts as read individually or in bulk.'
    ],
    suggestedFaqIds: [13]
  },
  '/audit': {
    routePattern: '/audit',
    topic_es: '¿Cómo auditar la trazabilidad y firmas?',
    topic_en: 'How to audit traceability and signatures?',
    description_es: 'Inspección de bitácoras inmutables, firmas digitales y cumplimiento normativo.',
    description_en: 'Inspecting immutable ledgers, digital signatures, and regulatory compliance.',
    primaryArticleId: 'aud-log',
    primaryCategoryId: 'audit',
    quickTips_es: [
      'Cada acción queda registrada con fecha, hora UTC, usuario y dirección IP.',
      'Las firmas digitales de aprobación son inmutables y quedan anexadas al historial.',
      'Ideal para auditorías de calidad ISO 9001 o auditorías de clientes externos.'
    ],
    quickTips_en: [
      'Every event is immutably logged with timestamp, user ID, and IP address.',
      'Digital approval signatures are permanently attached to order records.',
      'Tailored for ISO 9001 quality audits and external client reviews.'
    ],
    suggestedFaqIds: [16, 20]
  },
  '/dashboard': {
    routePattern: '/dashboard',
    topic_es: '¿Cómo interpretar el panel de control?',
    topic_en: 'How to interpret the dashboard?',
    description_es: 'Resumen de indicadores clave de planta, órdenes recientes y estado de maquinaria.',
    description_en: 'Plant KPI metrics summary, recent work orders, and machine operational health.',
    primaryArticleId: 'gs-dashboard',
    primaryCategoryId: 'getting-started',
    quickTips_es: [
      'Visualiza la disponibilidad global de tu planta y el total de máquinas activas.',
      'Haz clic en cualquier alerta crítica para atender la avería de inmediato.',
      'Accede a las órdenes de trabajo recientes con un solo clic.'
    ],
    quickTips_en: [
      'Inspect global plant uptime availability and active machine count.',
      'Click any critical alert to address the emergency immediately.',
      'Access recent work orders with a single click.'
    ],
    suggestedFaqIds: [1, 2]
  }
};
