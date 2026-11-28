-- OpenThesaurus - Deutscher Thesaurus - MySQL Dump
-- Copyright (C) 2003-2026 Daniel Naber (www.danielnaber.de)
-- export date: Fri Nov 27 11:15:02 PM UTC 2026
-- A few rows written for tests/references.test.mjs, in the dump's format (CC BY-SA 4.0, from openthesaurus.de).
INSERT INTO `category` VALUES
(7,1,'Ökonomie',0x00);
INSERT INTO `category_link` VALUES
(1,0,7,2);
INSERT INTO `language` VALUES
(1,0,'English','en',0x01),
(2,0,'German','de',0x00);
INSERT INTO `synset` VALUES
(1,1,0,0x01,1,NULL,NULL,NULL,NULL),
(2,1,0,0x01,2,NULL,NULL,NULL,NULL),
(3,1,0,0x00,3,NULL,NULL,NULL,NULL),
(4,1,0,0x01,4,NULL,NULL,NULL,NULL),
(5,1,0,0x01,5,NULL,NULL,NULL,NULL);
INSERT INTO `synset_link` VALUES
(1,0,NULL,NULL,1,1,4,1);
INSERT INTO `term` VALUES
(10,0,2,NULL,NULL,NULL,1,NULL,'Bank',NULL),
(11,0,2,NULL,NULL,NULL,1,NULL,'Sitzbank',NULL),
(12,0,2,NULL,NULL,NULL,2,NULL,'Bank',NULL),
(13,0,2,NULL,NULL,NULL,2,NULL,'Geldhaus',NULL),
(14,0,2,2,NULL,NULL,2,'','Moneten-Laden',NULL),
(15,0,2,NULL,NULL,NULL,3,NULL,'Bank',NULL),
(16,0,2,NULL,NULL,NULL,4,NULL,'Sitzmöbel',NULL),
(17,0,1,NULL,NULL,NULL,2,NULL,'bank',NULL),
(20,0,2,NULL,NULL,NULL,5,NULL,'nah (räumlich)',NULL),
(21,0,2,NULL,NULL,NULL,5,NULL,'in der Nähe',NULL),
(22,0,2,NULL,NULL,NULL,4,NULL,'weit weg',NULL),
(23,0,2,NULL,NULL,NULL,4,NULL,'it\'s ''quoted''',NULL);
INSERT INTO `term_level` VALUES
(2,1,'umgangssprachlich','ugs.',3);
INSERT INTO `term_link` VALUES
(1,0,1,20,22);
