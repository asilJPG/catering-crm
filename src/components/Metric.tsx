import {Card} from '@astryxdesign/core/Card';
import {ClickableCard} from '@astryxdesign/core/ClickableCard';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Heading, Text} from '@astryxdesign/core/Text';

/**
 * Плитка с цифрой: подпись, значение и пояснение мелким шрифтом.
 * С `onClick` плитка нажимается и открывает документы, из которых сложилась цифра.
 */
export function Metric({
  label,
  value,
  hint,
  onClick,
}: {
  label: string;
  value: string;
  hint?: string;
  onClick?: () => void;
}) {
  const body = (
    <VStack gap={1}>
      <HStack hAlign="between" gap={2}>
        <Text type="label" color="secondary">
          {label}
        </Text>
        {onClick ? (
          <Text type="supporting" color="secondary">
            из чего →
          </Text>
        ) : null}
      </HStack>
      <Heading level={2}>{value}</Heading>
      {hint ? (
        <Text type="supporting" color="secondary">
          {hint}
        </Text>
      ) : null}
    </VStack>
  );
  return onClick ? (
    <ClickableCard label={`${label}: открыть документы`} onClick={onClick}>
      {body}
    </ClickableCard>
  ) : (
    <Card>{body}</Card>
  );
}
