import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PrismaModule } from './prisma.module';
import { PrismaService } from './prisma.service';

describe('PrismaModule', () => {
  it('fournit PrismaService sans se connecter et le ferme à l’arrêt', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ DATABASE_URL: 'postgresql://vitrio:vitrio@localhost:5432/vitrio' })],
        }),
        PrismaModule,
      ],
    }).compile();
    const prisma = moduleRef.get(PrismaService);
    const disconnect = vi.spyOn(prisma, '$disconnect').mockResolvedValue();

    await moduleRef.close();

    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
