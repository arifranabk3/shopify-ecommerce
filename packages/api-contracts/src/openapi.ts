export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Elvora AI Commerce OS API',
    version: '1.0.0',
    description: 'Autonomous, multi-tenant, multi-store Commerce Operating System API specification.'
  },
  servers: [
    {
      url: 'http://localhost:4000/api/v1',
      description: 'Local Development Server'
    }
  ],
  components: {
    securitySchemes: {
      cookieAuth: {
        type: 'apiKey',
        in: 'cookie',
        name: 'elvora_session'
      },
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT'
      }
    },
    schemas: {
      StandardResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          data: { type: 'object' },
          meta: {
            type: 'object',
            properties: {
              requestId: { type: 'string', example: 'd3b07384-d113-4927-a006-25e2e8587121' }
            }
          }
        }
      },
      StandardError: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          error: {
            type: 'object',
            properties: {
              code: { type: 'string', example: 'VALIDATION_ERROR' },
              message: { type: 'string', example: 'Request validation failed' },
              details: { type: 'array', items: { type: 'object' } }
            }
          },
          meta: {
            type: 'object',
            properties: {
              requestId: { type: 'string' }
            }
          }
        }
      }
    }
  },
  paths: {
    '/auth/register': {
      post: {
        summary: 'Create account and initial organization',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password', 'name'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  password: { type: 'string', minLength: 8 },
                  name: { type: 'string', minLength: 2 }
                }
              }
            }
          }
        },
        responses: {
          '201': { description: 'Registration successful' },
          '400': { description: 'Validation error' },
          '409': { description: 'User already exists' }
        }
      }
    },
    '/auth/login': {
      post: {
        summary: 'Authenticate and establish session',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string' },
                  password: { type: 'string' }
                }
              }
            }
          }
        },
        responses: {
          '200': { description: 'Authentication successful' },
          '401': { description: 'Invalid credentials' }
        }
      }
    },
    '/organizations': {
      get: {
        summary: 'List user memberships and organizations',
        security: [{ cookieAuth: [] }, { bearerAuth: [] }],
        responses: {
          '200': { description: 'List of accessible organizations' }
        }
      },
      post: {
        summary: 'Create a new tenant organization',
        security: [{ cookieAuth: [] }, { bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name'],
                properties: {
                  name: { type: 'string' },
                  slug: { type: 'string' }
                }
              }
            }
          }
        },
        responses: {
          '201': { description: 'Organization created' }
        }
      }
    },
    '/stores': {
      get: {
        summary: 'List stores belonging to active tenant',
        security: [{ cookieAuth: [] }, { bearerAuth: [] }],
        parameters: [
          {
            name: 'x-organization-id',
            in: 'header',
            required: true,
            schema: { type: 'string' }
          }
        ],
        responses: {
          '200': { description: 'Stores in organization' }
        }
      },
      post: {
        summary: 'Register store in fleet',
        security: [{ cookieAuth: [] }, { bearerAuth: [] }],
        parameters: [
          {
            name: 'x-organization-id',
            in: 'header',
            required: true,
            schema: { type: 'string' }
          }
        ],
        responses: {
          '201': { description: 'Store registered' }
        }
      }
    },
    '/approvals': {
      get: {
        summary: 'List approval requests',
        security: [{ cookieAuth: [] }, { bearerAuth: [] }],
        parameters: [
          {
            name: 'status',
            in: 'query',
            schema: { type: 'string', enum: ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'] }
          }
        ],
        responses: {
          '200': { description: 'Approval requests matching criteria' }
        }
      }
    },
    '/approvals/{id}/approve': {
      post: {
        summary: 'Approve pending request',
        security: [{ cookieAuth: [] }, { bearerAuth: [] }],
        responses: {
          '200': { description: 'Request approved' },
          '400': { description: 'Invalid state transition' },
          '403': { description: 'Insufficient permissions' }
        }
      }
    },
    '/health': {
      get: {
        summary: 'Liveness check',
        responses: {
          '200': { description: 'Service alive' }
        }
      }
    },
    '/health/ready': {
      get: {
        summary: 'Readiness check for database connectivity',
        responses: {
          '200': { description: 'Database connected and service ready' },
          '503': { description: 'Service unavailable' }
        }
      }
    }
  }
};
