/** The ZenUML diagram's diagnostic codes. */
export const ZENUML_INVALID_GROUP_COLOR = 'ZENUML_INVALID_GROUP_COLOR';

/** A syntax error in a ZenUML diagram. */
export const ZENUML_PARSE = 'ZENUML_PARSE';

/** An opening `{` has no matching `}`. */
export const ZENUML_UNCLOSED_BLOCK = 'ZENUML_UNCLOSED_BLOCK';

/**
 * A line still being typed that ZenUML draws anyway, such as a fragment header with no body
 * (`if(x)`, `par`): drawn as far as it goes, with this warning.
 */
export const ZENUML_INCOMPLETE = 'ZENUML_INCOMPLETE';

/** A closing `}` has no matching `{`. */
export const ZENUML_UNEXPECTED_CLOSER = 'ZENUML_UNEXPECTED_CLOSER';

/** More than one `@Starter` declaration appeared; the latest one is used. */
export const ZENUML_DUPLICATE_STARTER = 'ZENUML_DUPLICATE_STARTER';

/** A participant width was non-finite, non-positive, or above the supported maximum and was ignored. */
export const ZENUML_INVALID_WIDTH = 'ZENUML_INVALID_WIDTH';
