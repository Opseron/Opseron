import Ajv from 'ajv';
import type { ISchemaRegistry } from '@Opseron/kafka-client';

export type JSONSchema = Record<string, unknown>;

const ajv = new Ajv({ allErrors: true });

export class SchemaRegistry implements ISchemaRegistry {
  private schemas = new Map<string, JSONSchema>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private validators = new Map<string, ReturnType<typeof ajv.compile<any>>>();

  register(topic: string, schema: JSONSchema): void {
    this.schemas.set(topic, schema);
    this.validators.set(topic, ajv.compile(schema));
  }

  validate(topic: string, payload: unknown): { valid: boolean; errors?: string[] } {
    const validate = this.validators.get(topic);
    if (!validate) return { valid: true };
    const valid = validate(payload);
    if (valid) return { valid: true };
    return {
      valid: false,
      errors: (validate.errors ?? []).map(e => `${e.instancePath} ${e.message}`),
    };
  }

  getSchema(topic: string): JSONSchema | undefined {
    return this.schemas.get(topic);
  }
}
